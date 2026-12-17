using Backend.FileSystem;
using NUnit.Framework;

namespace Backend.Tests
{
    public class DocumentReaderTests
    {
        [Test]
        public void RoundTripsSupportedEncodingsAndRevisions()
        {
            foreach (var encoding in new System.Text.Encoding[] {
                new System.Text.UTF8Encoding(false), System.Text.Encoding.UTF8, System.Text.Encoding.Unicode,
                System.Text.Encoding.BigEndianUnicode, System.Text.Encoding.UTF32, new System.Text.UTF32Encoding(true, true)
            })
            {
                const string text = "Rōma\r\n";
                byte[] bytes = [.. encoding.Preamble, .. encoding.GetBytes(text)];
                var content = DocumentContent.Decode(bytes);
                Assert.That(content.Text, Is.EqualTo(text));
                Assert.That(content.Encode(), Is.EqualTo(bytes));
                Assert.That(DocumentContent.RevisionOf(bytes), Is.Not.EqualTo(DocumentContent.RevisionOf([.. bytes, 1])));
            }
        }

        [TestCase(true)]
        [TestCase(false)]
        public void RetainsUtf8PreambleAndLineEndings(bool preamble)
        {
            var root = Directory.CreateTempSubdirectory();
            try
            {
                const string text = "Rōma\r\nSecond\n";
                File.WriteAllText(Path.Combine(root.FullName, "Note.md"), text, new System.Text.UTF8Encoding(preamble));
                using var folder = new ActiveFolder();
                folder.Open(root.FullName);
                var document = new DocumentReader(folder).Read(folder.Current!.Id, null, "Note.md");
                Assert.That(document.Text, Is.EqualTo(text));
                Assert.That(document.Encoding, Is.EqualTo("utf-8"));
                Assert.That(document.HasPreamble, Is.EqualTo(preamble));
            }
            finally
            {
                root.Delete(true);
            }
        }

        [Test]
        [Platform("Win")]
        public void TracksDocumentMovesAcrossFolders()
        {
            var root = Directory.CreateTempSubdirectory();
            try
            {
                var destination = root.CreateSubdirectory("History");
                var file = new FileInfo(Path.Combine(root.FullName, "Rome.md"));
                File.WriteAllText(file.FullName, "Rome");
                using var folder = new ActiveFolder();
                folder.Open(root.FullName);
                new DocumentReader(folder).Read(folder.Current!.Id, null, file.Name);
                var moved = new TaskCompletionSource<FileChange>();
                folder.Changed += (_, change) =>
                {
                    if (change?.Previous == file.Name)
                        moved.TrySetResult(change);
                };
                File.Move(file.FullName, Path.Combine(destination.FullName, file.Name));
                Assert.That(moved.Task.Wait(5000), Is.True);
                Assert.That(moved.Task.Result.Relative, Is.EqualTo(Path.Combine("History", file.Name)));
            }
            finally
            {
                root.Delete(true);
            }
        }

        [Test]
        public void ReadsByIdAndRelativePathWithoutChangingTheSource()
        {
            var root = Directory.CreateTempSubdirectory();
            try
            {
                using var folder = new ActiveFolder();
                var file = new FileInfo(Path.Combine(root.CreateSubdirectory("History").FullName, "Rome.md"));
                const string text = "---\r\ntitle: Rome\r\n---\r\n# Rōma";
                File.WriteAllText(file.FullName, text);
                folder.Open(root.FullName);
                var reader = new DocumentReader(folder);
                var rootId = folder.Current!.Id;
                var document = reader.Read(rootId, folder.GetId(file), null);
                Assert.That(document.Text, Is.EqualTo(text));
                Assert.That(reader.Read(rootId, null, document.Relative), Is.EqualTo(document));
                Assert.Throws<ArgumentException>(() => reader.Read(rootId, null, "../Other.md"));
                Assert.Throws<ArgumentException>(() => reader.Read(rootId, null, file.FullName));
                Assert.Throws<IOException>(() => reader.Read(Guid.NewGuid(), document.Id, null));
                Assert.That(File.ReadAllText(file.FullName), Is.EqualTo(text));
            }
            finally
            {
                root.Delete(true);
            }
        }
    }
}
