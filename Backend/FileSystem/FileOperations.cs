using Backend.Services;

namespace Backend.FileSystem
{
    public class FileOperations(IRecycleBin recycleBin)
    {
        public FileSystemInfo Create(DirectoryInfo parent, string name, bool isFolder)
        {
            if (!isFolder && !Path.HasExtension(name))
            {
                ValidateName(name);
                name += ".md";
            }

            var path = Destination(parent, name);
            if (isFolder)
                return Directory.CreateDirectory(path);

            using var stream = File.Open(path, FileMode.CreateNew, FileAccess.Write);
            return new FileInfo(path);
        }

        public FileInfo Add(DirectoryInfo parent, FileInfo source)
        {
            parent.Refresh();
            source.Refresh();
            if (!parent.Exists || parent.Attributes.HasFlag(FileAttributes.ReparsePoint))
                throw new IOException("Choose an accessible destination folder.");
            if (!source.Exists || source.Attributes.HasFlag(FileAttributes.ReparsePoint))
                throw new IOException("Choose an accessible file that is not a link.");

            ValidateName(source.Name);
            var extension = source.Extension == source.Name ? "" : source.Extension;
            var stem = source.Name[..^extension.Length];
            for (var index = 0; ; index++)
            {
                var name = index == 0 ? source.Name : $"{stem} ({index}){extension}";
                var path = Path.Combine(parent.FullName, name);
                if (Path.Exists(path) || ConflictsWithAttachments(name, path))
                    continue;

                return source.CopyTo(path, false);
            }
        }

        public FileSystemInfo Move(FileSystemInfo item, DirectoryInfo parent, string name)
        {
            var destination = Destination(parent, name);
            if (item is DirectoryInfo)
            {
                if (destination.StartsWith(item.FullName + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                    throw new IOException("A folder cannot be moved into itself.");

                Directory.Move(item.FullName, destination);
                return new DirectoryInfo(destination);
            }

            var assets = Assets(item);
            var target = Path.ChangeExtension(destination, ".assets");
            if (assets != null)
            {
                if (!IsMarkdown(name))
                    throw new IOException("Keep the .md extension for a note with attachments.");
                if (item.Name != name)
                {
                    AttachmentLinks.Rename(item.FullName, destination, assets, target);
                    return new FileInfo(destination);
                }
                Directory.Move(assets, target);
            }

            try
            {
                File.Move(item.FullName, destination);
            }
            catch
            {
                if (assets != null)
                    Directory.Move(target, assets);
                throw;
            }
            return new FileInfo(destination);
        }

        public void Recycle(FileSystemInfo item)
        {
            var assets = Assets(item);
            recycleBin.Move(item.FullName);
            if (assets != null)
            {
                try
                {
                    recycleBin.Move(assets);
                }
                catch (Exception error)
                {
                    var name = Path.GetFileName(assets);
                    var recovery = Directory.Exists(assets)
                        ? $"Restore \"{item.Name}\" from the Recycle Bin. \"{name}\" remains in its original folder."
                        : $"Restore \"{item.Name}\" from the Recycle Bin and check it for \"{name}\" too.";
                    throw new IOException($"The note was recycled but recycling its attachments could not be confirmed. {recovery}", error);
                }
            }
        }

        internal static string? Assets(FileSystemInfo item)
        {
            if (item is not FileInfo || !IsMarkdown(item.Name))
                return null;

            var path = Path.ChangeExtension(item.FullName, ".assets");
            if (!Directory.Exists(path))
                return null;
            if (File.GetAttributes(path).HasFlag(FileAttributes.ReparsePoint))
                throw new IOException("Cannot modify linked attachments.");
            return path;
        }

        private static bool IsMarkdown(string name) => name.EndsWith(".md", StringComparison.OrdinalIgnoreCase);

        private static string Destination(DirectoryInfo parent, string name)
        {
            ValidateName(name);
            var path = Path.Combine(parent.FullName, name);
            if (Path.Exists(path))
                throw new IOException("That name is already in use.");

            if (ConflictsWithAttachments(name, path))
                throw new IOException("That name conflicts with a note or its attachments.");

            return path;
        }

        private static bool ConflictsWithAttachments(string name, string path) =>
            name.EndsWith(".assets", StringComparison.OrdinalIgnoreCase) && File.Exists(Path.ChangeExtension(path, ".md"))
            || IsMarkdown(name) && Directory.Exists(Path.ChangeExtension(path, ".assets"));

        private static void ValidateName(string name)
        {
            if (string.IsNullOrWhiteSpace(name) || name.Trim() != name || name.EndsWith('.')
                || name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || name.Contains('\\'))
                throw new ArgumentException("Enter a valid file or folder name.");
        }
    }
}
