using Backend.Controllers;
using Backend.Data;
using Backend.Data.Entities;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using NUnit.Framework;
using System.Net;
using System.Net.Http.Json;

namespace Backend.Tests
{
    public class TreeControllerTests
    {
        private readonly Folder _folder = new() { Name = "Projects" };
        private readonly Folder _emptyFolder = new() { Name = "Empty" };
        private readonly Folder _childFolder = new() { Name = "Research" };
        private readonly Folder _parentFolder = new() { Name = "Archive" };
        private readonly Note _note = new() { Name = "Draft" };
        private WebApplicationFactory<TreeController> _factory = null!;
        private HttpClient _client = null!;

        [OneTimeSetUp]
        public void SetUp()
        {
            _factory = new WebApplicationFactory<TreeController>();
            _client = _factory.CreateClient(new WebApplicationFactoryClientOptions
            {
                BaseAddress = new Uri("https://localhost"),
                AllowAutoRedirect = false
            });

            using var scope = _factory.Services.CreateScope();
            var context = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            Assert.That(context.Database.ProviderName, Is.EqualTo("Microsoft.EntityFrameworkCore.InMemory"));
            context.Database.EnsureDeleted();
            _folder.Folders.Add(_parentFolder);
            _parentFolder.Folders.Add(_childFolder);
            _folder.Notes.Add(_note);
            _childFolder.Notes.Add(new Note { Name = "Details" });
            context.Folders.AddRange(_folder, _emptyFolder);
            context.Notes.AddRange(new Note { Name = "Ideas" }, new Note { Name = "Agenda" });
            context.SaveChanges();
        }

        [OneTimeTearDown]
        public void TearDown()
        {
            _client.Dispose();
            _factory.Dispose();
        }

        [Test]
        public async Task RootListsFoldersBeforeNotesInAlphabeticalOrder()
        {
            var nodes = await _client.GetFromJsonAsync<Node[]>("/api/tree/nodes/children");

            Assert.That(nodes!.Select(node => node.Name), Is.EqualTo(new[] { "Empty", "Projects", "Agenda", "Ideas" }));
        }

        [Test]
        public async Task ChildrenIncludeOnlyImmediateDescendants()
        {
            var nodes = await _client.GetFromJsonAsync<Node[]>($"/api/tree/nodes/children?parentId={_folder.Id}");

            Assert.That(nodes, Is.EqualTo(new[]
            {
                new Node(_parentFolder.Id, "Archive", "Folder", true),
                new Node(_note.Id, "Draft", "Note", false)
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
            Assert.That(note, Is.EqualTo(new Node(_note.Id, "Draft", "Note", false)));
        }

        [Test]
        public async Task MissingNodeReturnsNotFound()
        {
            using var response = await _client.GetAsync($"/api/tree/nodes/{Guid.Empty}");

            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.NotFound));
        }

        private record Node(Guid Id, string Name, string TreeNodeType, bool HasChildren);
    }
}
