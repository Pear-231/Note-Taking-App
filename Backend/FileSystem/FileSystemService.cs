namespace Backend.FileSystem
{
    public class FileSystemService
    {
        public IEnumerable<FileSystemInfo> GetChildren(DirectoryInfo folder, bool showAssets = false)
        {
            return Enumerate(folder, showAssets)
                .OrderBy(item => item is FileInfo)
                .ThenBy(item => item.Name, StringComparer.OrdinalIgnoreCase);
        }

        public bool HasChildren(DirectoryInfo folder, bool showAssets = false)
        {
            try
            {
                return Enumerate(folder, showAssets).Any();
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException)
            {
                return false;
            }
        }

        internal static bool IsAssetFolder(FileSystemInfo item) =>
            item is DirectoryInfo && item.Name.EndsWith(".assets", StringComparison.OrdinalIgnoreCase)
            && File.Exists(Path.ChangeExtension(item.FullName, ".md"));

        private static IEnumerable<FileSystemInfo> Enumerate(DirectoryInfo folder, bool showAssets = false)
        {
            foreach (var item in folder.EnumerateFileSystemInfos())
            {
                if (item.Attributes.HasFlag(FileAttributes.ReparsePoint))
                    continue;

                if (!showAssets && IsAssetFolder(item))
                    continue;

                yield return item;
            }
        }
    }
}
