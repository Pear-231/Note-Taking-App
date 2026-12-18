using System.Security.Cryptography;
using System.Text.Json;

namespace Backend.FileSystem
{
    public static class NotesBackup
    {
        private record Entry(string Path, long Modified, string? Hash);

        public static void Create(string source, string destination)
        {
            var target = Destination(source, destination);
            var entries = Inspect(source);
            Copy(source, Path.Combine(target, "Files"), entries);
            using var manifest = File.Open(Path.Combine(target, "Manifest.json"), FileMode.CreateNew, FileAccess.Write);
            JsonSerializer.Serialize(manifest, entries);
        }

        public static void Restore(string source, string destination)
        {
            var target = Destination(source, destination);
            var files = Path.Combine(source, "Files");
            var entries = Inspect(files);
            var expected = JsonSerializer.Deserialize<Entry[]>(File.ReadAllBytes(Path.Combine(source, "Manifest.json")));
            if (expected == null || !entries.SequenceEqual(expected))
                throw new IOException("Backup verification failed. Nothing was restored.");
            Copy(files, target, entries);
        }

        private static string Destination(string source, string destination)
        {
            var root = new DirectoryInfo(source);
            if (!root.Exists || root.Attributes.HasFlag(FileAttributes.ReparsePoint))
                throw new IOException("Select an existing folder that is not a link.");
            var target = Path.GetFullPath(destination);
            if (Path.Exists(target) || !Directory.Exists(Path.GetDirectoryName(target)))
                throw new IOException("Choose a new folder in an existing directory.");
            for (var parent = Directory.GetParent(target); parent != null; parent = parent.Parent)
            {
                if (parent.Attributes.HasFlag(FileAttributes.ReparsePoint) ||
                    parent.FullName.Equals(Path.TrimEndingDirectorySeparator(root.FullName), StringComparison.OrdinalIgnoreCase))
                    throw new IOException("Choose a destination outside the source folder without linked parents.");
            }
            return target;
        }

        private static Entry[] Inspect(string source)
        {
            var entries = new List<Entry>();
            var pending = new Stack<DirectoryInfo>();
            pending.Push(new DirectoryInfo(source));
            while (pending.TryPop(out var directory))
            {
                if (!directory.Exists || directory.Attributes.HasFlag(FileAttributes.ReparsePoint))
                    throw new IOException($"Missing or linked folder: {directory.FullName}");
                foreach (var item in directory.EnumerateFileSystemInfos())
                {
                    if (item.Attributes.HasFlag(FileAttributes.ReparsePoint))
                        throw new IOException($"Cannot copy linked item: {item.FullName}");
                    string? hash = null;
                    if (item is DirectoryInfo child)
                        pending.Push(child);
                    else
                    {
                        using var stream = File.OpenRead(item.FullName);
                        hash = Convert.ToHexString(SHA256.HashData(stream));
                    }
                    entries.Add(new Entry(Path.GetRelativePath(source, item.FullName), item.LastWriteTimeUtc.Ticks, hash));
                }
            }
            return entries.OrderBy(entry => entry.Path, StringComparer.Ordinal).ToArray();
        }

        private static void Copy(string source, string target, Entry[] entries)
        {
            Directory.CreateDirectory(target);
            foreach (var entry in entries)
            {
                var path = Path.Combine(target, entry.Path);
                if (entry.Hash == null)
                    Directory.CreateDirectory(path);
                else
                    File.Copy(Path.Combine(source, entry.Path), path);
            }

            foreach (var entry in entries.Reverse().Where(entry => entry.Hash == null))
                Directory.SetLastWriteTimeUtc(Path.Combine(target, entry.Path), new DateTime(entry.Modified, DateTimeKind.Utc));
            if (!Inspect(target).SequenceEqual(entries))
                throw new IOException($"Copy verification failed. Do not use {target}.");
        }
    }
}
