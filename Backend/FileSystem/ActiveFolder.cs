namespace Backend.FileSystem
{
    public record FolderState(Guid Id, string Path, long Revision);

    public class ActiveFolder
    {
        private readonly Lock _lock = new();
        private readonly Dictionary<Guid, string> _paths = [];
        private readonly Dictionary<string, Guid> _ids = [];
        private DirectoryInfo? _root;

        public Guid GetId(FileSystemInfo item)
        {
            lock (_lock)
            {
                if (_ids.TryGetValue(item.FullName, out var id))
                    return id;

                id = Guid.NewGuid();
                _ids.Add(item.FullName, id);
                _paths.Add(id, item.FullName);
                return id;
            }
        }

        public FileSystemInfo? Find(Guid? id)
        {
            lock (_lock)
            {
                if (_root == null)
                    return null;

                var item = _root as FileSystemInfo;
                if (id.HasValue)
                {
                    if (!_paths.TryGetValue(id.Value, out var path))
                        return null;
                    item = Directory.Exists(path) ? new DirectoryInfo(path) : new FileInfo(path);
                }

                // A previously listed folder can be replaced by a junction between requests.
                for (FileSystemInfo? current = item; current != null; current = current is FileInfo file ? file.Directory : ((DirectoryInfo)current).Parent)
                {
                    current.Refresh();
                    if (!current.Exists || current.Attributes.HasFlag(FileAttributes.ReparsePoint))
                        return null;
                    if (current.FullName == _root.FullName)
                        return item;
                }
                return null;
            }
        }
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
                _paths.Clear();
                _ids.Clear();
                _root = new DirectoryInfo(Path.TrimEndingDirectorySeparator(folder.FullName));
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
                _paths.Clear();
                _ids.Clear();
                _root = null;
                _state = null;
            }
        }
    }
}
