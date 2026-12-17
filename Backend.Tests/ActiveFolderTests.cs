using Backend.FileSystem;
using NUnit.Framework;

namespace Backend.Tests
{
    public class ActiveFolderTests
    {
        [Test]
        public void ReplacingAFolderInvalidatesOldSelectionsIncludingChildren()
        {
            var root = Directory.CreateTempSubdirectory();
            try
            {
                using var active = new ActiveFolder();
                var original = root.CreateSubdirectory("Archive");
                var child = original.CreateSubdirectory("Rome");
                active.Open(root.FullName);
                var id = active.GetId(child);
                Directory.Move(original.FullName, Path.Combine(root.FullName, "Other"));
                root.CreateSubdirectory("Archive").CreateSubdirectory("Rome");

                Assert.That(() => active.Current!.Revision, Is.GreaterThan(0L).After(5000, 25));
                Assert.That(active.Find(id), Is.Null);
                Assert.Throws<IOException>(() => active.Require(id));
            }
            finally
            {
                root.Delete(true);
            }
        }

        [Test]
        public void DistinguishesAMissingRootFromAnEmptyFolderAndResumesWatching()
        {
            var root = Directory.CreateTempSubdirectory();
            try
            {
                using var active = new ActiveFolder();
                var folder = root.CreateSubdirectory("Notes");
                active.Open(folder.FullName);
                folder.Delete();
                Assert.That(active.Current!.IsUnavailable, Is.True);
                folder.Create();
                var restored = active.Current!;
                Assert.That(restored.IsUnavailable, Is.False);
                folder.CreateSubdirectory("History");
                Assert.That(() => active.Current!.Revision, Is.GreaterThan(restored.Revision).After(5000, 25));
            }
            finally
            {
                root.Delete(true);
            }
        }

        [Test]
        public void ExternalChangesAdvanceTheRevisionOnlyForTheActiveFolder()
        {
            var root = Directory.CreateTempSubdirectory();
            try
            {
                using var active = new ActiveFolder();
                var first = root.CreateSubdirectory("First");
                var second = root.CreateSubdirectory("Second");
                active.Open(first.FullName);
                var path = Path.Combine(first.FullName, "Note.md");
                File.WriteAllText(path, "Text");
                Assert.That(() => active.Current!.Revision, Is.GreaterThan(0L).After(5000, 25));
                active.Open(second.FullName);
                File.Delete(path);
                Assert.That(active.Current!.Revision, Is.Zero);
                second.CreateSubdirectory("New");
                Assert.That(() => active.Current!.Revision, Is.GreaterThan(0L).After(5000, 25));
            }
            finally
            {
                root.Delete(true);
            }
        }

        [Test]
        public void FailedChangesLeaveTheOpenFolderIntact()
        {
            var root = Directory.CreateTempSubdirectory();
            try
            {
                using var active = new ActiveFolder();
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
