using Backend.Controllers;
using Backend.FileSystem;
using Backend.Services;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using NUnit.Framework;
using System.Net;
using System.Net.Http.Json;

namespace Backend.Tests
{
    public class FileSystemControllerTests
    {
        [Test]
        public void SearchesNestedDocumentsAndExcludesManagedAssets()
        {
            using var root = new TemporaryFolder();
            var nested = Directory.CreateDirectory(Path.Combine(root.Path, "History"));
            File.WriteAllText(Path.Combine(nested.FullName, "Rome.md"), "Forum");
            File.WriteAllText(Path.Combine(nested.FullName, "Other.txt"), "Elsewhere");
            File.WriteAllText(Path.Combine(nested.FullName, "Map.pdf"), "Forum");
            var assets = nested.CreateSubdirectory("Rome.assets");
            File.WriteAllText(Path.Combine(assets.FullName, "Secret.txt"), "Forum");
            using var folder = new ActiveFolder();
            folder.Open(root.Path);
            var search = new SearchController(new FolderSearch(folder, new FileSystemService()));
            var id = folder.Current!.Id;
            var names = search.Search(id, null, default).Entries;
            Assert.That(names.Select(entry => entry.Name), Is.EquivalentTo(new[] { "History", "Rome.md", "Other.txt", "Map.pdf" }));
            var results = search.Search(id, "forum", default).Entries;
            Assert.That(results, Has.Count.EqualTo(2));
            Assert.That(results.Single(entry => entry.Text == "Forum").Name, Is.EqualTo("Rome.md"));
            Assert.That(results.Single(entry => entry.Name == "Other.txt").Text, Is.Null);
            Assert.Throws<IOException>(() => search.Search(Guid.NewGuid(), null, default));
        }

        private class Dialogs : IFileDialogService
        {
            public string? Selection { get; set; }
            public Task<string?> SelectFolder(string description) => Task.FromResult(Selection);
            public Task<string?> SelectImage() => Task.FromResult(Selection);
            public Task<string?> SaveFile(string name) => Task.FromResult(Selection);
            public string[] Files { get; set; } = [];
            public Action? OnSelectFiles { get; set; }
            public Task<string[]> SelectFiles()
            {
                OnSelectFiles?.Invoke();
                return Task.FromResult(Files);
            }
        }

        private sealed class TemporaryFolder : IDisposable
        {
            private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory();
            public string Path => _folder.FullName;
            public void Dispose() => _folder.Delete(true);
        }

        [Test]
        public async Task PickerAndUploadSharePortableImageStorage()
        {
            using var root = new TemporaryFolder();
            using var source = new TemporaryFolder();
            using var folder = new ActiveFolder();
            var note = new FileInfo(Path.Combine(root.Path, "Day one.md"));
            File.WriteAllText(note.FullName, "Initial");
            folder.Open(root.Path);
            var dialogs = new Dialogs();
            using var host = new WebApplicationFactory<TreeController>();
            using var factory = host.WithWebHostBuilder(builder =>
                builder.ConfigureServices(services => services.AddSingleton(folder).AddSingleton<IFileDialogService>(dialogs)));
            using var client = factory.CreateClient(new() { BaseAddress = new Uri("https://localhost") });
            client.DefaultRequestHeaders.Add("X-Notes-App", "1");
            var url = $"/api/files/{folder.Current!.Id}/{folder.GetId(note)}/images";
            using var cancelled = await client.PostAsync(url + "/pick", null);
            Assert.That(await cancelled.Content.ReadAsStringAsync(), Is.EqualTo("null"));
            dialogs.Selection = Path.Combine(source.Path, "Map.gif");
            var bytes = Convert.FromBase64String("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==");
            File.WriteAllBytes(dialogs.Selection, bytes);
            using var picked = await client.PostAsync(url + "/pick", null);
            Assert.That(await picked.Content.ReadAsStringAsync(), Does.Contain("Day%20one.assets/Map.gif"));
            using var form = new MultipartFormDataContent { { new ByteArrayContent(bytes), "image", "Map.gif" } };
            using var uploaded = await client.PostAsync(url, form);
            Assert.That(await uploaded.Content.ReadAsStringAsync(), Does.Contain("Map%20%281%29.gif"));
            Assert.That(await client.GetByteArrayAsync(url + "?relative=Day%20one.assets/Map.gif"), Is.EqualTo(bytes));
            Assert.That(File.ReadAllText(note.FullName), Is.EqualTo("Initial"));
        }

        [Test]
        public async Task AddsSelectedFilesToTheRequestedFolderAndReportsIndividualFailures()
        {
            using var root = new TemporaryFolder();
            using var source = new TemporaryFolder();
            using var folder = new ActiveFolder();
            var archive = Directory.CreateDirectory(Path.Combine(root.Path, "Archive"));
            folder.Open(root.Path);
            var dialogs = new Dialogs();
            using var host = new WebApplicationFactory<TreeController>();
            using var factory = host.WithWebHostBuilder(builder =>
                builder.ConfigureServices(services => services.AddSingleton(folder).AddSingleton<IFileDialogService>(dialogs)));
            using var client = factory.CreateClient(new() { BaseAddress = new Uri("https://localhost") });
            client.DefaultRequestHeaders.Add("X-Notes-App", "1");
            var url = $"/api/files/{folder.Current!.Id}/add";
            var destination = new { parentId = folder.GetId(archive) };
            using var cancelled = await client.PostAsJsonAsync(url, destination);
            Assert.That((await cancelled.Content.ReadFromJsonAsync<FilesController.AddResult>())!.Added, Is.Empty);
            var note = Path.Combine(source.Path, "Notes.md");
            var pdf = Path.Combine(source.Path, "Book.pdf");
            File.WriteAllText(note, "[Read](Book.pdf) ![Map](Lost%20map.png) [Site](https://example.org)");
            File.WriteAllBytes(pdf, [0, 1, 2, 255]);
            dialogs.Files = [note, Path.Combine(source.Path, "Missing.jpg"), pdf];
            using var added = await client.PostAsJsonAsync(url, destination);
            added.EnsureSuccessStatusCode();
            var result = (await added.Content.ReadFromJsonAsync<FilesController.AddResult>())!;
            Assert.That(result.Added.Select(file => file.Name), Is.EqualTo(new[] { "Notes.md", "Book.pdf" }));
            Assert.That(result.Errors.Single(), Does.Contain("Missing.jpg"));
            Assert.That(result.Warnings.Single(), Does.Contain("Lost%20map.png"));
            Assert.That(File.ReadAllBytes(Path.Combine(archive.FullName, "Notes.md")), Is.EqualTo(File.ReadAllBytes(note)));
            Assert.That(folder.Require(result.Added[0].Id).FullName, Is.EqualTo(Path.Combine(archive.FullName, "Notes.md")));
            Assert.That(File.ReadAllBytes(Path.Combine(archive.FullName, "Book.pdf")), Is.EqualTo(File.ReadAllBytes(pdf)));
            Assert.That(Directory.GetFiles(root.Path), Is.Empty);

            var files = $"/api/files/{folder.Current!.Id}";
            var document = (await client.GetFromJsonAsync<Document>($"{files}/document?id={result.Added[0].Id}"))!;
            var edit = new FilesController.SaveRequest(new DocumentContent("Edited", document.Encoding, document.HasPreamble),
                document.Revision);
            using var saved = await client.PostAsJsonAsync($"{files}/{document.Id}/save", edit);
            saved.EnsureSuccessStatusCode();
            Assert.That(File.ReadAllText(document.Path), Is.EqualTo("Edited"));
            Assert.That(File.ReadAllText(note), Is.EqualTo(document.Text));
        }

        [Test]
        public async Task ChangingTheRootWhileThePickerIsOpenCannotRedirectAnAddition()
        {
            using var first = new TemporaryFolder();
            using var second = new TemporaryFolder();
            using var source = new TemporaryFolder();
            using var folder = new ActiveFolder();
            folder.Open(first.Path);
            var path = Path.Combine(source.Path, "Example.txt");
            File.WriteAllText(path, "Original");
            var dialogs = new Dialogs { Files = [path], OnSelectFiles = () => folder.Open(second.Path) };
            using var host = new WebApplicationFactory<TreeController>();
            using var factory = host.WithWebHostBuilder(builder =>
                builder.ConfigureServices(services => services.AddSingleton(folder).AddSingleton<IFileDialogService>(dialogs)));
            using var client = factory.CreateClient(new() { BaseAddress = new Uri("https://localhost") });
            client.DefaultRequestHeaders.Add("X-Notes-App", "1");
            using var response = await client.PostAsJsonAsync($"/api/files/{folder.Current!.Id}/add",
                new FilesController.DestinationRequest(null));
            var result = (await response.Content.ReadFromJsonAsync<FilesController.AddResult>())!;
            Assert.That(result.Added, Is.Empty);
            Assert.That(result.Errors.Single(), Does.Contain("Example.txt"));
            Assert.That(Directory.GetFiles(first.Path), Is.Empty);
            Assert.That(Directory.GetFiles(second.Path), Is.Empty);
            Assert.That(File.ReadAllText(path), Is.EqualTo("Original"));
        }

        [Test]
        public async Task SaveAsAuthorisesOnlyTheChosenCopyUntilTheFolderChanges()
        {
            using var root = new TemporaryFolder();
            using var outside = new TemporaryFolder();
            var dialogs = new Dialogs();
            using var folder = new ActiveFolder();
            folder.Open(root.Path);
            using var host = new WebApplicationFactory<TreeController>();
            using var factory = host.WithWebHostBuilder(builder =>
                builder.ConfigureServices(services => services.AddSingleton(folder).AddSingleton<IFileDialogService>(dialogs)));
            using var client = factory.CreateClient(new() { BaseAddress = new Uri("https://localhost") });
            client.DefaultRequestHeaders.Add("X-Notes-App", "1");
            var url = $"/api/files/{folder.Current!.Id}";
            var request = new FilesController.SaveAsRequest("Note.md", new DocumentContent("One", "utf-8", false), []);
            using var cancelled = await client.PostAsJsonAsync($"{url}/save-as", request);
            Assert.That(await cancelled.Content.ReadAsStringAsync(), Is.EqualTo("null"));
            dialogs.Selection = Path.Combine(outside.Path, "Copy.md");
            using var saved = await client.PostAsJsonAsync($"{url}/save-as", request);
            saved.EnsureSuccessStatusCode();
            var copy = (await saved.Content.ReadFromJsonAsync<Document>())!;
            Assert.That(copy.Relative, Is.Empty);
            Assert.That(folder.Find(copy.Id), Is.Null);
            var update = new FilesController.SaveRequest(request.Content with { Text = "Two" }, copy.Revision);
            using var edited = await client.PostAsJsonAsync($"{url}/{copy.Id}/save", update);
            edited.EnsureSuccessStatusCode();
            Assert.That(File.ReadAllText(dialogs.Selection), Is.EqualTo("Two"));
            var assets = Directory.CreateDirectory(Path.Combine(outside.Path, "Copy.assets"));
            File.WriteAllText(Path.Combine(assets.FullName, "unused.txt"), "Keep");
            dialogs.Selection = Path.Combine(root.Path, "New Copy.md");
            var draft = request with
            {
                SourceId = copy.Id,
                Content = new DocumentContent("![Picture](Copy.assets/image.jpg)", "utf-16", true)
            };
            using var duplicate = await client.PostAsJsonAsync($"{url}/save-as", draft);
            duplicate.EnsureSuccessStatusCode();
            Assert.That(File.ReadAllText(dialogs.Selection), Is.EqualTo("![Picture](New%20Copy.assets/image.jpg)"));
            Assert.That(File.ReadAllText(Path.Combine(root.Path, "New Copy.assets", "unused.txt")), Is.EqualTo("Keep"));
            using var collision = await client.PostAsJsonAsync($"{url}/save-as", draft);
            Assert.That(collision.IsSuccessStatusCode, Is.False);
            Assert.That(File.ReadAllText(Path.Combine(assets.FullName, "unused.txt")), Is.EqualTo("Keep"));
            folder.Open(root.Path);
            using var stale = await client.PostAsJsonAsync($"/api/files/{folder.Current!.Id}/{copy.Id}/save", update);
            Assert.That(stale.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest));
        }

        [Test]
        public async Task OpeningRequiresExplicitRequestAndCancellationPreservesSelection()
        {
            using var temporary = new TemporaryFolder();
            var dialogs = new Dialogs { Selection = temporary.Path };
            using var host = new WebApplicationFactory<TreeController>();
            using var factory = host.WithWebHostBuilder(builder =>
                builder.ConfigureServices(services => services.AddSingleton(_ => new ActiveFolder()).AddSingleton<IFileDialogService>(dialogs)));
            using var client = factory.CreateClient(new() { BaseAddress = new Uri("https://localhost") });
            const string url = "/api/filesystem/open";
            using var refused = await client.PostAsync(url, null);
            Assert.That(refused.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden));
            client.DefaultRequestHeaders.Add("X-Notes-App", "1");
            using var opened = await client.PostAsync(url, null);
            var state = await opened.Content.ReadFromJsonAsync<FolderState>();
            Assert.That(state?.Path, Is.EqualTo(Path.TrimEndingDirectorySeparator(new DirectoryInfo(dialogs.Selection).FullName)));
            var files = $"/api/files/{state!.Id}";
            using var created = await client.PostAsJsonAsync($"{files}/create", new { name = "Draft", isFolder = false });
            var id = await created.Content.ReadFromJsonAsync<Guid>();
            using var renamed = await client.PostAsJsonAsync($"{files}/{id}/rename", "Next.md");
            Assert.That(renamed.IsSuccessStatusCode, Is.True);
            Assert.That(File.Exists(Path.Combine(temporary.Path, "Next.md")), Is.True);
            using var invalid = await client.PostAsJsonAsync($"{files}/create", new { name = "../Outside" });
            Assert.That(invalid.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest));
            dialogs.Selection = null;
            using var cancelled = await client.PostAsync(url, null);
            Assert.That((await cancelled.Content.ReadFromJsonAsync<FolderState>())?.Id, Is.EqualTo(state.Id));
            using var closed = await client.PostAsync("/api/filesystem/close", null);
            using var stale = await client.PostAsJsonAsync($"{files}/create", new { name = "Stale" });
            Assert.That(stale.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest));
            Assert.That(await closed.Content.ReadAsStringAsync(), Is.EqualTo("null"));
        }
    }
}
