using Backend.FileSystem;
using Backend.Services;
using NUnit.Framework;
using System.Runtime.Versioning;

namespace Backend.Tests
{
    [SupportedOSPlatform("windows")]
    public class RecycleBinTests
    {
        [Test, Explicit("Uses the Windows Recycle Bin with a unique temporary folder.")]
        [Platform("Win"), Apartment(ApartmentState.STA)]
        public void RestoreNoteAttachmentsAndNestedFolder()
        {
            var root = Directory.CreateTempSubdirectory("NotesRecovery-");
            var files = new FileOperations(new RecycleBin());
            var note = files.Create(root, "Trip.md", false);
            var assets = root.CreateSubdirectory("Trip.assets");
            var archive = root.CreateSubdirectory("Archive");
            var image = Path.Combine(assets.FullName, "Map.gif");
            var nested = Path.Combine(archive.CreateSubdirectory("Rome").FullName, "Walk.txt");
            const string text = "![Map](Trip.assets/Map.gif)";
            var bytes = Convert.FromBase64String("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==");
            File.WriteAllText(note.FullName, text);
            File.WriteAllBytes(image, bytes);
            File.WriteAllText(nested, "Forum");

            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application")!)!;
            dynamic bin = shell.NameSpace(10);
            try
            {
                files.Recycle(note);
                Assert.That(Path.Exists(note.FullName), Is.False);
                Assert.That(Path.Exists(assets.FullName), Is.False);
                files.Recycle(archive);
                Assert.That(Path.Exists(archive.FullName), Is.False);
            }
            finally
            {
                // Only this test writes into the unique source directory.
                var restore = new List<object>();
                foreach (dynamic item in bin.Items())
                {
                    if (string.Equals((string)bin.GetDetailsOf(item, 1), root.FullName, StringComparison.OrdinalIgnoreCase))
                        restore.Add(item);
                }
                foreach (dynamic item in restore)
                    item.InvokeVerb("undelete");
            }

            Assert.That(() => File.Exists(note.FullName) && File.Exists(image) && File.Exists(nested),
                Is.True.After(10000, 100), root.FullName);
            Assert.That(File.ReadAllText(note.FullName), Is.EqualTo(text));
            Assert.That(File.ReadAllBytes(image), Is.EqualTo(bytes));
            Assert.That(File.ReadAllText(nested), Is.EqualTo("Forum"));
            root.Delete(true);
        }
    }
}
