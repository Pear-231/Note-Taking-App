using Backend.FileSystem;
using NUnit.Framework;

namespace Backend.Tests
{
    public class DocumentWriterTests
    {
        [Test]
        public void RejectsStaleWritesAndAcceptsAnIdenticalRetry()
        {
            var root = Directory.CreateTempSubdirectory();
            try
            {
                var file = new FileInfo(Path.Combine(root.FullName, "Draft.md"));
                var original = new DocumentContent("Before", "utf-8", true);
                var first = DocumentWriter.Write(file, original, null);
                var edited = original with { Text = "Edited\r\n" };
                var saved = DocumentWriter.Write(file, edited, first.Revision);
                Assert.That(saved.Conflict, Is.False);
                Assert.That(File.ReadAllBytes(file.FullName), Is.EqualTo(edited.Encode()));
                Assert.That(DocumentWriter.Write(file, edited, first.Revision), Is.EqualTo(saved));
                var conflict = DocumentWriter.Write(file, original, first.Revision);
                Assert.That(conflict, Is.EqualTo(new SaveResult(saved.Revision, true)));
                Assert.That(File.ReadAllText(file.FullName), Is.EqualTo(edited.Text));
                Assert.Throws<IOException>(() => DocumentWriter.Write(file, original, null));
                Assert.That(root.GetFiles(), Has.Length.EqualTo(1));
                File.Delete(file.FullName);
                Assert.Throws<IOException>(() => DocumentWriter.Write(file, original, saved.Revision));
                Assert.That(root.GetFiles(), Is.Empty);
            }
            finally
            {
                root.Delete(true);
            }
        }
    }
}
