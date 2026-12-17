using Backend.FileSystem;
using NUnit.Framework;

namespace Backend.Tests
{
    public class ImageAttachmentTests
    {
        private DirectoryInfo _root = null!;
        private FileInfo _note = null!;

        [SetUp]
        public void SetUp()
        {
            _root = Directory.CreateTempSubdirectory();
            _note = new FileInfo(Path.Combine(_root.FullName, "Old Rome.md"));
            File.WriteAllText(_note.FullName, "");
        }

        [TearDown]
        public void TearDown() => _root.Delete(true);

        [TestCase("png", "89504E470D0A1A0A", "image/png")]
        [TestCase("jpg", "FFD8FFE000104A46", "image/jpeg")]
        [TestCase("JPEG", "FFD8FFE000104A46", "image/jpeg")]
        [TestCase("gif", "4749463839610100", "image/gif")]
        public void PreservesBytesAndNumbersDuplicates(string extension, string signature, string type)
        {
            var bytes = Convert.FromHexString(signature);
            var name = "A #1." + extension;
            var url = ImageAttachments.Insert(_note, name, new MemoryStream(bytes));
            Assert.That(url, Is.EqualTo("Old%20Rome.assets/A%20%231." + extension));
            var copy = ImageAttachments.Insert(_note, name, new MemoryStream(bytes));
            Assert.That(copy, Does.Contain("%281%29"));
            var image = ImageAttachments.Read(_root, _note, Uri.UnescapeDataString(url));
            Assert.That(image.ContentType, Is.EqualTo(type));
            Assert.That(image.Bytes, Is.EqualTo(bytes));
            Assert.That(new FileSystemService().GetChildren(_root).Count(), Is.EqualTo(1));
        }

        [Test]
        public void RejectsUnsupportedImagesAndTraversalBeforeWriting()
        {
            var gif = "GIF89a123"u8.ToArray();
            foreach (var name in new[] { "../a.gif", "a.webp", "a.png", "a.svg" })
                Assert.Throws<ArgumentException>(() => ImageAttachments.Insert(_note, name, new MemoryStream(gif)));
            Assert.That(_root.GetDirectories(), Is.Empty);
            Assert.Throws<ArgumentException>(() => ImageAttachments.Read(_root, _note, "../outside.png"));
        }
    }
}
