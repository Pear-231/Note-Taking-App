using Backend.FileSystem;
using NUnit.Framework;

namespace Backend.Tests
{
    public class RecentFoldersTests
    {
        [Test]
        public void RestoresLastFolderUntilExplicitlyClosedAndKeepsRecentPathsUnique()
        {
            var root = Directory.CreateTempSubdirectory();
            try
            {
                var path = Path.Combine(root.FullName, "folders.json");
                var first = root.CreateSubdirectory("First").FullName;
                var second = root.CreateSubdirectory("Second").FullName;
                using (var folder = new ActiveFolder(new RecentFolders(path)))
                {
                    folder.Open(first);
                    folder.Open(second);
                    folder.Open(first);
                }

                using var restored = new ActiveFolder(new RecentFolders(path));
                Assert.That(restored.Current?.Path, Is.EqualTo(first));
                Assert.That(restored.Recent, Is.EqualTo(new[] { first, second }));
                Assert.Throws<ArgumentException>(() => restored.OpenRecent(root.FullName));
                restored.Close();
                using var closed = new ActiveFolder(new RecentFolders(path));
                Assert.That(closed.Current, Is.Null);
                closed.OpenRecent(second);
                Assert.That(closed.Current?.Path, Is.EqualTo(second));
            }
            finally
            {
                root.Delete(true);
            }
        }
    }
}
