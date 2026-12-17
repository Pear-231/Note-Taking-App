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
        private class Dialogs : IFileDialogService
        {
            public string? Selection { get; set; }
            public Task<string?> SelectFolder(string description) => Task.FromResult(Selection);
            public Task<string?> SelectFile() => throw new NotSupportedException();
        }

        private sealed class TemporaryFolder : IDisposable
        {
            private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory();
            public string Path => _folder.FullName;
            public void Dispose() => _folder.Delete(true);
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
