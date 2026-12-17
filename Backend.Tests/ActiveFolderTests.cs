using Backend.FileSystem;
using NUnit.Framework;

namespace Backend.Tests
{
    public class ActiveFolderTests
    {
        [Test]
        public void FailedChangesLeaveTheOpenFolderIntact()
        {
            var root = Directory.CreateTempSubdirectory();
            try
            {
                var active = new ActiveFolder();
                active.Create(root.FullName, "Notes");
                var current = active.Current;
                Assert.That(current?.Path, Is.EqualTo(Path.Combine(root.FullName, "Notes")));
                Assert.Throws<ArgumentException>(() => active.Create(root.FullName, "../Other"));
                Assert.Throws<IOException>(() => active.Create(root.FullName, "Notes"));
                Assert.Throws<IOException>(() => active.Open(Path.Combine(root.FullName, "Missing")));
                Assert.That(active.Current, Is.EqualTo(current));
                active.Close();
                Assert.That(active.Current, Is.Null);
            }
            finally
            {
                root.Delete(true);
            }
        }
    }
}
