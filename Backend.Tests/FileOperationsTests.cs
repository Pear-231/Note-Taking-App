using Backend.FileSystem;
using Backend.Services;
using Markdig;
using NUnit.Framework;
using System.Text;

namespace Backend.Tests
{
    public class FileOperationsTests
    {
        private class TestBin : IRecycleBin
        {
            public List<string> Paths { get; } = [];
            public string? Unsupported { get; set; }

            public void Move(string path)
            {
                if (path == Unsupported)
                    throw new PlatformNotSupportedException("This location does not support recycling.");
                Paths.Add(path);
            }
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
        public void MovedAndRenamedNoteRendersWithRelativeImagesInMarkdig()
        {
            var note = new FileInfo(Path.Combine(_root.FullName, "Old Rome.md"));
            var bytes = Convert.FromBase64String("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==");
            File.WriteAllText(note.FullName, "");
            var url = ImageAttachments.Insert(note, "Map #1.gif", new MemoryStream(bytes));
            File.WriteAllText(note.FullName, $"![Map]({url})\r\n", Encoding.Unicode);
            var archive = _root.CreateSubdirectory("Archive");
            var moved = _files.Move(note, archive, note.Name);
            var renamed = _files.Move(moved, archive, "New Rome.md");
            var content = DocumentContent.Decode(File.ReadAllBytes(renamed.FullName));
            Assert.That(content.Encoding, Is.EqualTo("utf-16"));
            const string expected = "New%20Rome.assets/Map%20%231.gif";
            Assert.That(Markdown.ToHtml(content.Text), Does.Contain($"src=\"{expected}\""));
            Assert.That(File.ReadAllBytes(Path.Combine(archive.FullName, Uri.UnescapeDataString(expected))), Is.EqualTo(bytes));
        }

        [TestCase("Book.md", "Book (1).md", "Book (2).md")]
        [TestCase("a.b.pdf", "a.b (1).pdf", "a.b (2).pdf")]
        [TestCase("LICENSE", "LICENSE (1)", "LICENSE (2)")]
        [TestCase(".env", ".env (1)", ".env (2)")]
        public void NumbersCopiesInTheSameFolder(string name, string first, string second)
        {
            var source = new FileInfo(Path.Combine(_root.FullName, name));
            File.WriteAllText(source.FullName, "Original");
            var copy = _files.Add(_root, source);
            Assert.That(copy.Name, Is.EqualTo(first));
            File.WriteAllText(copy.FullName, "Keep me");
            Assert.That(_files.Add(_root, source).Name, Is.EqualTo(second));
            Assert.That(File.ReadAllText(copy.FullName), Is.EqualTo("Keep me"));
        }

        [Test]
        public void AvoidsTakingOwnershipOfAnExistingAssetsFolder()
        {
            var destination = _root.CreateSubdirectory("Archive");
            destination.CreateSubdirectory("Rome.assets");
            destination.CreateSubdirectory("Rome (1).md");
            var source = new FileInfo(Path.Combine(_root.FullName, "Rome.md"));
            File.WriteAllText(source.FullName, "Text");
            Assert.That(_files.Add(destination, source).Name, Is.EqualTo("Rome (2).md"));
        }

        [TestCase("Export.md")]
        [TestCase("Scan.pdf")]
        [TestCase("LICENSE")]
        public void AddsIndependentCopiesWithoutConvertingContent(string name)
        {
            var source = new FileInfo(Path.Combine(_root.FullName, name));
            byte[] bytes = [0, 255, 13, 10, 65];
            File.WriteAllBytes(source.FullName, bytes);
            var destination = _root.CreateSubdirectory("Archive");
            var copy = _files.Add(destination, source);
            Assert.That(copy.FullName, Is.EqualTo(Path.Combine(destination.FullName, name)));
            Assert.That(File.ReadAllBytes(copy.FullName), Is.EqualTo(bytes));
            File.WriteAllText(copy.FullName, "Edited copy");
            Assert.That(File.ReadAllBytes(source.FullName), Is.EqualTo(bytes));
        }

        [Test]
        public void RejectsMissingSourcesAndDestinations()
        {
            var missing = new FileInfo(Path.Combine(_root.FullName, "Missing.txt"));
            Assert.Throws<IOException>(() => _files.Add(_root, missing));
            File.WriteAllText(missing.FullName, "Text");
            Assert.Throws<IOException>(() => _files.Add(new DirectoryInfo(Path.Combine(_root.FullName, "Missing")), missing));
        }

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

        [TestCase(true)]
        [TestCase(false)]
        public void RecyclingFailureDoesNotFallBackToDeletion(bool failOnNote)
        {
            var note = _files.Create(_root, "Trip.md", false);
            var assets = _root.CreateSubdirectory("Trip.assets");
            var image = Path.Combine(assets.FullName, "Map.png");
            File.WriteAllText(note.FullName, "Draft");
            File.WriteAllText(image, "Original");
            _bin.Unsupported = failOnNote ? note.FullName : assets.FullName;
            if (failOnNote)
            {
                Assert.Throws<PlatformNotSupportedException>(() => _files.Recycle(note));
                Assert.That(_bin.Paths, Is.Empty);
                Assert.That(File.ReadAllText(note.FullName), Is.EqualTo("Draft"));
            }
            else
            {
                var error = Assert.Throws<IOException>(() => _files.Recycle(note));
                Assert.That(_bin.Paths, Is.EqualTo(new[] { note.FullName }));
                Assert.That(error!.Message, Does.Contain("Restore").And.Contain("Trip.md").And.Contain("Trip.assets"));
            }
            Assert.That(File.ReadAllText(image), Is.EqualTo("Original"));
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
