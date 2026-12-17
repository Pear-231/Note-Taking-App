using Backend.FileSystem;
using NUnit.Framework;

namespace Backend.Tests
{
    public class FileSystemServiceTests
    {
        private readonly FileSystemService _service = new();
        private DirectoryInfo _root = null!;

        [SetUp]
        public void SetUp()
        {
            _root = Directory.CreateTempSubdirectory();
        }

        [TearDown]
        public void TearDown() => _root.Delete(true);

        [Test]
        public void ListsDirectChildrenWithFoldersFirstAndHidesOnlyAssociatedAssets()
        {
            _root.CreateSubdirectory("Rome.assets");
            _root.CreateSubdirectory("Other.assets");
            var history = _root.CreateSubdirectory("History");
            File.WriteAllText(Path.Combine(_root.FullName, "Rome.md"), "");
            File.WriteAllText(Path.Combine(_root.FullName, "Agenda.md"), "");

            Assert.That(_service.HasChildren(history), Is.False);
            history.CreateSubdirectory("Archive");
            Assert.That(_service.HasChildren(history), Is.True);
            Assert.That(_service.GetChildren(_root).Select(item => item.Name),
                Is.EqualTo(new[] { "History", "Other.assets", "Agenda.md", "Rome.md" }));
        }
    }
}
