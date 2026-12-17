namespace Backend.FileSystem
{
    public record FolderState(Guid Id, string Path, long Revision);

    public class ActiveFolder
    {
        private readonly Lock _lock = new();
        private DirectoryInfo? _root;
        private FolderState? _state;

        public FolderState? Current
        {
            get
            {
                lock (_lock)
                    return _state;
            }
        }

        public void Open(string path)
        {
            var folder = new DirectoryInfo(path);
            if (!folder.Exists || folder.Attributes.HasFlag(FileAttributes.ReparsePoint))
                throw new IOException("Select an accessible folder that is not a link.");

            folder.EnumerateFileSystemInfos().Any();
            lock (_lock)
            {
                _root = folder;
                _state = new FolderState(Guid.NewGuid(), folder.FullName, 0);
            }
        }

        public void Create(string parent, string name)
        {
            if (string.IsNullOrWhiteSpace(name) || name != name.Trim() || name.EndsWith('.')
                || name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || name.Contains('\\'))
                throw new ArgumentException("Enter a valid folder name.");

            var path = Path.Combine(parent, name);
            lock (_lock)
            {
                if (!Directory.Exists(parent) || Path.Exists(path))
                    throw new IOException("The parent is unavailable or the name is already in use.");

                Open(Directory.CreateDirectory(path).FullName);
            }
        }

        public void Close()
        {
            lock (_lock)
            {
                _root = null;
                _state = null;
            }
        }
    }
}
