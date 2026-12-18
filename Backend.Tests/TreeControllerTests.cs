using Backend.Controllers;
using Backend.FileSystem;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using NUnit.Framework;
using System.Net;
using System.Net.Http.Json;

namespace Backend.Tests
{
    public class TreeControllerTests
    {
        private DirectoryInfo _root = null!;
        private Node _folder = null!;
        private Node _emptyFolder = null!;
        private Node _childFolder = null!;
        private Node _parentFolder = null!;
        private Node _note = null!;
        private WebApplicationFactory<TreeController> _factory = null!;
        private HttpClient _client = null!;

        [OneTimeSetUp]
        public async Task SetUp()
        {
            _factory = new WebApplicationFactory<TreeController>().WithWebHostBuilder(builder =>
                builder.ConfigureServices(services => services.AddSingleton(_ => new ActiveFolder())));
            _client = _factory.CreateClient(new WebApplicationFactoryClientOptions
            {
                BaseAddress = new Uri("https://localhost"),
                AllowAutoRedirect = false
            });

            _root = Directory.CreateTempSubdirectory();
            var projects = _root.CreateSubdirectory("Projects");
            _root.CreateSubdirectory("Empty");
            var research = projects.CreateSubdirectory("Archive").CreateSubdirectory("Research");
            File.WriteAllText(Path.Combine(research.FullName, "Details.md"), "");
            File.WriteAllText(Path.Combine(projects.FullName, "Draft.md"), "");
            File.WriteAllText(Path.Combine(_root.FullName, "Ideas.md"), "");
            File.WriteAllText(Path.Combine(_root.FullName, "Agenda.md"), "");
            var assets = _root.CreateSubdirectory("Ideas.assets");
            File.WriteAllText(Path.Combine(assets.CreateSubdirectory("Maps").FullName, "Map.png"), "");
            _factory.Services.GetRequiredService<ActiveFolder>().Open(_root.FullName);

            var root = await _client.GetFromJsonAsync<Node[]>("/api/tree/nodes/children");
            _folder = root!.Single(node => node.Name == "Projects");
            _emptyFolder = root!.Single(node => node.Name == "Empty");
            var children = await _client.GetFromJsonAsync<Node[]>($"/api/tree/nodes/children?parentId={_folder.Id}");
            _parentFolder = children!.Single(node => node.Name == "Archive");
            _note = children!.Single(node => node.Name == "Draft.md");
            var archive = await _client.GetFromJsonAsync<Node[]>($"/api/tree/nodes/children?parentId={_parentFolder.Id}");
            _childFolder = archive!.Single();
        }

        [OneTimeTearDown]
        public void TearDown()
        {
            _client.Dispose();
            _factory.Dispose();
            _root.Delete(true);
        }

        [Test]
        public async Task RootListsFoldersBeforeNotesInAlphabeticalOrder()
        {
            var nodes = await _client.GetFromJsonAsync<Node[]>("/api/tree/nodes/children");

            Assert.That(nodes!.Select(node => node.Name), Is.EqualTo(new[] { "Empty", "Projects", "Agenda.md", "Ideas.md" }));
        }

        [Test]
        public async Task ChildrenIncludeOnlyImmediateDescendants()
        {
            var nodes = await _client.GetFromJsonAsync<Node[]>($"/api/tree/nodes/children?parentId={_folder.Id}");

            Assert.That(nodes, Is.EqualTo(new[]
            {
                new Node(_parentFolder.Id, "Archive", "Folder", true),
                new Node(_note.Id, "Draft.md", "Note", false)
            }));
        }

        [Test]
        public async Task FolderWithOnlySubfoldersHasChildren()
        {
            var folder = await _client.GetFromJsonAsync<Node>($"/api/tree/nodes/{_parentFolder.Id}");
            var children = await _client.GetFromJsonAsync<Node[]>($"/api/tree/nodes/children?parentId={_parentFolder.Id}");

            Assert.That(folder, Is.EqualTo(new Node(_parentFolder.Id, "Archive", "Folder", true)));
            Assert.That(children, Is.EqualTo(new[] { new Node(_childFolder.Id, "Research", "Folder", true) }));
        }

        [Test]
        public async Task UnknownParentReturnsEmptyChildren()
        {
            var nodes = await _client.GetFromJsonAsync<Node[]>($"/api/tree/nodes/children?parentId={Guid.Empty}");

            Assert.That(nodes, Is.Empty);
        }

        [Test]
        public async Task EmptyFolderHasNoChildren()
        {
            var nodes = await _client.GetFromJsonAsync<Node[]>($"/api/tree/nodes/children?parentId={_emptyFolder.Id}");

            Assert.That(nodes, Is.Empty);
        }

        [Test]
        public async Task GetNodeDistinguishesFoldersAndNotes()
        {
            var folder = await _client.GetFromJsonAsync<Node>($"/api/tree/nodes/{_childFolder.Id}");
            var empty = await _client.GetFromJsonAsync<Node>($"/api/tree/nodes/{_emptyFolder.Id}");
            var note = await _client.GetFromJsonAsync<Node>($"/api/tree/nodes/{_note.Id}");

            Assert.That(folder, Is.EqualTo(new Node(_childFolder.Id, "Research", "Folder", true)));
            Assert.That(empty, Is.EqualTo(new Node(_emptyFolder.Id, "Empty", "Folder", false)));
            Assert.That(note, Is.EqualTo(new Node(_note.Id, "Draft.md", "Note", false)));
        }

        [Test]
        public async Task MissingNodeReturnsNotFound()
        {
            using var response = await _client.GetAsync($"/api/tree/nodes/{Guid.Empty}");

            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.NotFound));
        }

        [Test]
        public async Task ManagedAssetsAreOptionalAndProtectedAtEveryLevel()
        {
            const string url = "/api/tree/nodes/children?showAssets=true";
            var nodes = await _client.GetFromJsonAsync<Node[]>(url);
            var assets = nodes!.Single(node => node.Name == "Ideas.assets");
            var maps = (await _client.GetFromJsonAsync<Node[]>($"{url}&parentId={assets.Id}"))!.Single();
            var image = (await _client.GetFromJsonAsync<Node[]>($"{url}&parentId={maps.Id}"))!.Single();
            var folder = _factory.Services.GetRequiredService<ActiveFolder>();
            foreach (var node in new[] { assets, maps, image })
            {
                Assert.That(node.IsAsset, Is.True);
                Assert.Throws<IOException>(() => folder.Require(node.Id));
            }
            Assert.That(await _client.GetFromJsonAsync<Node[]>($"/api/tree/nodes/children?parentId={maps.Id}"), Is.Empty);
            var search = new FolderSearch(folder, new FileSystemService());
            var id = folder.Current!.Id;
            Assert.That(search.Read(id, null, default, true).Entries.Count(entry => entry.IsAsset), Is.EqualTo(3));
            Assert.That(search.Read(id, "Maps", default, true).Entries.Any(entry => entry.IsAsset), Is.False);
        }

        private record Node(Guid Id, string Name, string TreeNodeType, bool HasChildren, bool IsAsset = false);
    }
}
