namespace Backend.FileSystem
{
    public record FolderState(Guid Id, string Path, long Revision, bool IsUnavailable = false);

    public record FileChange(Guid RootId, string Relative, string? Previous);

    public class ActiveFolder : IDisposable
    {
        private readonly Lock _lock = new();
        private readonly Dictionary<Guid, string> _paths = [];
        private readonly Dictionary<string, Guid> _ids = [];
        internal DocumentLocations Documents { get; private set; } = new();
        private readonly Dictionary<Guid, string> _external = [];
        private DirectoryInfo? _root;
        private FolderState? _state;
        private FileSystemWatcher? _watcher;

        private readonly RecentFolders? _recent;
        public event Action<string?, FileChange?>? Changed;
        public string? Warning { get; private set; }
        public IReadOnlyList<string> Recent => _recent?.Paths ?? [];

        public ActiveFolder(RecentFolders? recent = null)
        {
            _recent = recent;
            try
            {
                if (recent?.Load() is { } path)
                    Open(path);
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException or ArgumentException or System.Text.Json.JsonException)
            {
                Warning = "The last folder could not be restored.";
            }
        }

        public void OpenRecent(string path)
        {
            if (!Recent.Contains(path))
                throw new ArgumentException("Select a recently opened folder.");
            Open(path);
        }

        private void Remember(string? path)
        {
            try
            {
                _recent?.Save(path);
                Warning = null;
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException)
            {
                Warning = "Could not save recent folders.";
            }
        }

        public void Dispose()
        {
            lock (_lock)
                _watcher?.Dispose();
        }

        public T WithRoot<T>(Guid rootId, Func<DirectoryInfo, T> operation)
        {
            lock (_lock)
            {
                if (_state?.Id != rootId || Find(null) is not DirectoryInfo root)
                    throw new IOException("The active folder has changed.");
                return operation(root);
            }
        }

        internal bool IsAsset(FileSystemInfo item)
        {
            var directory = item as DirectoryInfo ?? ((FileInfo)item).Directory;
            while (directory != null && directory.FullName != _root?.FullName)
            {
                if (FileSystemService.IsAssetFolder(directory))
                    return true;
                directory = directory.Parent;
            }
            return false;
        }

        public FileSystemInfo Require(Guid id)
        {
            var item = Find(id) ?? throw new IOException("This item is no longer available.");
            if (IsAsset(item))
                throw new IOException("Manage attachments through their note.");
            return item;
        }

        internal Guid RegisterCopy(FileInfo file, DirectoryInfo root)
        {
            if (IsInside(file, root))
                return GetId(file);

            foreach (var pair in _external)
                if (pair.Value == file.FullName)
                    return pair.Key;

            var id = Guid.NewGuid();
            _external.Add(id, file.FullName);
            return id;
        }

        internal static bool IsInside(FileInfo file, DirectoryInfo root)
        {
            var relative = Path.GetRelativePath(root.FullName, file.FullName);
            return !Path.IsPathRooted(relative) && !relative.StartsWith(".." + Path.DirectorySeparatorChar);
        }

        internal FileInfo RequireDocument(Guid id)
        {
            if (!_external.TryGetValue(id, out var path))
                return Require(id) as FileInfo ?? throw new IOException("Select a file.");

            var file = new FileInfo(path);
            ValidateDestination(file);
            if (!file.Exists)
                throw new IOException("The saved copy is missing. Use Save As.");
            return file;
        }

        internal static void ValidateDestination(FileInfo file)
        {
            if (file.LinkTarget != null)
                throw new IOException("Choose a file that is not a link.");
            for (var parent = file.Directory; parent != null; parent = parent.Parent)
                if (!parent.Exists || parent.Attributes.HasFlag(FileAttributes.ReparsePoint))
                    throw new IOException("Select an accessible folder without links.");
        }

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

                FileSystemInfo item = _root;
                if (id.HasValue)
                {
                    if (!_paths.TryGetValue(id.Value, out var path))
                        return null;
                    item = Directory.Exists(path) ? new DirectoryInfo(path) : new FileInfo(path);
                }

                // A previously listed folder can be replaced by a junction between requests.
                FileSystemInfo? current = item;
                while (current != null)
                {
                    current.Refresh();
                    if (!current.Exists || current.Attributes.HasFlag(FileAttributes.ReparsePoint))
                        return null;
                    if (current.FullName == _root.FullName)
                        return item;
                    current = current is FileInfo file ? file.Directory : ((DirectoryInfo)current).Parent;
                }
                return null;
            }
        }

        public FolderState? Current
        {
            get
            {
                lock (_lock)
                {
                    if (_root == null || _state == null)
                        return null;

                    _root.Refresh();
                    if (!_root.Exists || _root.Attributes.HasFlag(FileAttributes.ReparsePoint))
                        return _state = _state with { IsUnavailable = true };

                    if (_state.IsUnavailable || _watcher?.EnableRaisingEvents != true)
                    {
                        try
                        {
                            Watch(_root);
                            _paths.Clear();
                            _ids.Clear();
                            Documents = new();
                            _state = _state with { Revision = _state.Revision + 1, IsUnavailable = false };
                        }
                        catch (Exception error) when (error is IOException or UnauthorizedAccessException or ArgumentException)
                        {
                            return _state = _state with { IsUnavailable = true };
                        }
                    }
                    return _state;
                }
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
                Watch(folder);
                _paths.Clear();
                _ids.Clear();
                _external.Clear();
                Documents = new();
                _root = new DirectoryInfo(Path.TrimEndingDirectorySeparator(folder.FullName));
                _state = new FolderState(Guid.NewGuid(), _root.FullName, 0);
                Remember(_root.FullName);
                Changed?.Invoke("*", null);
            }
        }

        private void Watch(DirectoryInfo folder)
        {
            var watcher = new FileSystemWatcher(folder.FullName) { IncludeSubdirectories = true };
            watcher.Created += OnChanged;
            watcher.Deleted += OnChanged;
            watcher.Changed += OnChanged;
            watcher.Renamed += OnChanged;
            watcher.Error += OnChanged;
            try
            {
                watcher.EnableRaisingEvents = true;
            }
            catch
            {
                watcher.Dispose();
                throw;
            }

            _watcher?.Dispose();
            _watcher = watcher;
        }

        private void OnChanged(object sender, EventArgs args)
        {
            lock (_lock)
            {
                if (_watcher != sender || _state == null)
                    return;

                _state = _state with { Revision = _state.Revision + 1 };
                if (args is FileSystemEventArgs change)
                {
                    // Windows File.Replace briefly moves the original to a sibling ~RF*.TMP.
                    // Once the replace completes, the document still belongs to the original path.
                    if (OperatingSystem.IsWindows() && change is RenamedEventArgs replaced
                        && replaced.FullPath.StartsWith(replaced.OldFullPath + "~RF", StringComparison.OrdinalIgnoreCase)
                        && replaced.FullPath.EndsWith(".TMP", StringComparison.OrdinalIgnoreCase)
                        && File.Exists(replaced.OldFullPath) && !File.Exists(replaced.FullPath))
                    {
                        NotifyParent(replaced.OldFullPath, new FileChange(_state.Id, replaced.OldName!, null));
                        return;
                    }

                    if (change.ChangeType == WatcherChangeTypes.Deleted)
                        Forget(change.FullPath);
                    if (change is RenamedEventArgs moved)
                        Forget(moved.OldFullPath);
                    var previous = Documents.Observe(change) ?? (change as RenamedEventArgs)?.OldFullPath;
                    NotifyParent(change.FullPath, new FileChange(_state.Id, change.Name!,
                        previous == null ? null : Path.GetRelativePath(_state.Path, previous)));
                    if (change is RenamedEventArgs rename)
                        NotifyParent(rename.OldFullPath);
                }
                else
                    Changed?.Invoke("*", null);
            }
        }

        private void Forget(string path)
        {
            var comparison = OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
            var prefix = path + Path.DirectorySeparatorChar;
            foreach (var key in _ids.Keys.Where(key => key.Equals(path, comparison) || key.StartsWith(prefix, comparison)).ToArray())
            {
                if (_ids.Remove(key, out var id))
                    _paths.Remove(id);
            }
        }

        private void NotifyParent(string path, FileChange? change = null)
        {
            var parent = Path.GetDirectoryName(path);
            if (parent == _root?.FullName)
                Changed?.Invoke("root", change);
            else if (parent != null && _ids.TryGetValue(parent, out var id))
                Changed?.Invoke(id.ToString(), change);
            else if (change != null)
                Changed?.Invoke(null, change);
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
                _external.Clear();
                Documents = new();
                _watcher?.Dispose();
                _watcher = null;
                _root = null;
                _state = null;
                Remember(null);
                Changed?.Invoke("*", null);
            }
        }
    }
}
