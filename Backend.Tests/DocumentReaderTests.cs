using Backend.FileSystem;
using NUnit.Framework;

namespace Backend.Tests
{
    public class DocumentReaderTests
    {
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
