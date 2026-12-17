namespace Backend.FileSystem
{
    public class FileSystemService
    {
        public IEnumerable<FileSystemInfo> GetChildren(DirectoryInfo folder)
        {
            return Enumerate(folder)
                .OrderBy(item => item is FileInfo)
                .ThenBy(item => item.Name, StringComparer.OrdinalIgnoreCase);
        }

        public bool HasChildren(DirectoryInfo folder)
        {
            try
            {
                return Enumerate(folder).Any();
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException)
            {
                return false;
            }
        }

        private static IEnumerable<FileSystemInfo> Enumerate(DirectoryInfo folder)
        {
            foreach (var item in folder.EnumerateFileSystemInfos())
            {
                if (item.Attributes.HasFlag(FileAttributes.ReparsePoint))
                    continue;

                if (item is DirectoryInfo && item.Name.EndsWith(".assets", StringComparison.OrdinalIgnoreCase)
                    && File.Exists(Path.ChangeExtension(item.FullName, ".md")))
                    continue;

                yield return item;
            }
        }
    }
}
