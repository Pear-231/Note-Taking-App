using Backend.FileSystem;
using Backend.Services;
using NUnit.Framework;

namespace Backend.Tests
{
    public class FileOperationsTests
    {
        private class TestBin : IRecycleBin
        {
            public List<string> Paths { get; } = [];
            public void Move(string path) => Paths.Add(path);
        }

        private DirectoryInfo _root = null!;
        private TestBin _bin = null!;
        private FileOperations _files = null!;

        [SetUp]
        public void SetUp()
        {
            _root = Directory.CreateTempSubdirectory();
            _bin = new TestBin();
            _files = new FileOperations(_bin);
        }

        [TearDown]
        public void TearDown() => _root.Delete(true);

        [Test]
        public void CreatesAndMovesWithoutOverwriting()
        {
            var file = _files.Create(_root, "Rome", false);
            Assert.That(file.Name, Is.EqualTo("Rome.md"));
            File.WriteAllText(file.FullName, "Text");
            Assert.Throws<IOException>(() => _files.Create(_root, "Rome.md", false));
            var folder = (DirectoryInfo)_files.Create(_root, "Archive", true);
            var moved = _files.Move(file, folder, "History.md");
            Assert.That(File.ReadAllText(moved.FullName), Is.EqualTo("Text"));
            Assert.Throws<IOException>(() => _files.Move(folder, folder, "Nested"));
        }

        [Test]
        public void RenamesAttachmentsAndOnlyChangesRelativeMarkdownLinks()
        {
            var note = _files.Create(_root, "Old Rome", false);
            _root.CreateSubdirectory("Old Rome.assets");
            const string text = "![Photo](Old%20Rome.assets/image.png)\r\n[Map](./Old%20Rome.assets/map.pdf)\r\n";
            const string code = "`![Example](Old%20Rome.assets/image.png)`";
            File.WriteAllText(note.FullName, text + code);
            var renamed = _files.Move(note, _root, "New Rome.md");
            Assert.That(File.ReadAllText(renamed.FullName), Is.EqualTo(text.Replace("Old", "New") + code));
            Assert.That(Directory.Exists(Path.Combine(_root.FullName, "New Rome.assets")), Is.True);
        }

        [TestCase("../outside")]
        [TestCase("..")]
        [TestCase("")]
        public void RejectsInvalidNames(string name)
        {
            Assert.Throws<ArgumentException>(() => _files.Create(_root, name, false));
        }

        [Test]
        public void MovesAndRecyclesNoteWithAttachments()
        {
            var note = _files.Create(_root, "Rome", false);
            _root.CreateSubdirectory("Rome.assets");
            var archive = _root.CreateSubdirectory("Archive");
            var moved = _files.Move(note, archive, note.Name);
            var assets = Path.Combine(archive.FullName, "Rome.assets");
            Assert.That(Directory.Exists(assets), Is.True);
            _files.Recycle(moved);
            Assert.That(_bin.Paths, Is.EqualTo(new[] { moved.FullName, assets }));
        }
    }
}
