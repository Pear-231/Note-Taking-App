using Backend.FileSystem;
using NUnit.Framework;

namespace Backend.Tests
{
    public class NotesBackupTests
    {
        [Test]
        public void RestoresEmptyFoldersNotesImagesAndDatesAndRejectsCorruption()
        {
            using var temporary = new TemporaryFolder();
            var root = new DirectoryInfo(temporary.Path);
            var notes = root.CreateSubdirectory("Notes");
            var backup = Path.Combine(root.FullName, "Backup");
            var restore = Path.Combine(root.FullName, "Restored");
            var note = Path.Combine(notes.FullName, "Trip.md");
            notes.CreateSubdirectory("Empty");
            File.WriteAllText(note, "Rome");
            File.SetLastWriteTimeUtc(note, DateTime.UtcNow.AddDays(-2));
            File.WriteAllBytes(Path.Combine(notes.CreateSubdirectory("Trip.assets").FullName, "Map.png"), [1, 2, 3]);
            Assert.Throws<IOException>(() => NotesBackup.Create(notes.FullName, Path.Combine(notes.FullName, "Inside")));
            NotesBackup.Create(notes.FullName, backup);
            NotesBackup.Restore(backup, restore);
            Assert.That(Directory.Exists(Path.Combine(restore, "Empty")), Is.True);
            Assert.That(File.ReadAllBytes(Path.Combine(restore, "Trip.assets", "Map.png")), Is.EqualTo(new byte[] { 1, 2, 3 }));
            Assert.That(File.GetLastWriteTimeUtc(Path.Combine(restore, "Trip.md")), Is.EqualTo(File.GetLastWriteTimeUtc(note)));
            Assert.Throws<IOException>(() => NotesBackup.Restore(backup, notes.FullName));
            File.WriteAllText(Path.Combine(backup, "Files", "Trip.md"), "Corrupt");
            var rejected = Path.Combine(root.FullName, "Rejected");
            Assert.Throws<IOException>(() => NotesBackup.Restore(backup, rejected));
            Assert.That(Directory.Exists(rejected), Is.False);
            Assert.That(File.ReadAllText(note), Is.EqualTo("Rome"));
            Assert.That(File.ReadAllText(Path.Combine(restore, "Trip.md")), Is.EqualTo("Rome"));
        }
    }
}
