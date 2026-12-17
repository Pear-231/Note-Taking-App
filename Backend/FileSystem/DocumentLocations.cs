using Microsoft.Win32.SafeHandles;
using System.Runtime.InteropServices;

namespace Backend.FileSystem
{
    // Windows can report a move between directories as a deletion followed by a creation.
    internal class DocumentLocations
    {
        private readonly Dictionary<string, Identity> _known = new(StringComparer.OrdinalIgnoreCase);
        private readonly Dictionary<Identity, (string Path, long Time)> _removed = [];

        public void Remember(FileInfo file, DirectoryInfo root)
        {
            if (!OperatingSystem.IsWindows())
                return;

            Track(file.FullName);
            for (var parent = file.Directory; parent != null && parent.FullName != root.FullName; parent = parent.Parent)
                Track(parent.FullName);
        }

        private void Track(string path)
        {
            if (Identify(path) is { } identity)
                _known[path] = identity;
        }

        public string? Observe(FileSystemEventArgs change)
        {
            if (!OperatingSystem.IsWindows())
                return null;

            var now = Environment.TickCount64;
            foreach (var entry in _removed.Where(pair => now - pair.Value.Time > 2000).ToArray())
                _removed.Remove(entry.Key);

            if (change is RenamedEventArgs rename)
                _known.Remove(rename.OldFullPath);
            if (change.ChangeType == WatcherChangeTypes.Deleted && _known.Remove(change.FullPath, out var previous))
                _removed[previous] = (change.FullPath, now);

            if (change.ChangeType == WatcherChangeTypes.Created && _removed.Count > 0
                && Identify(change.FullPath) is { } identity && _removed.Remove(identity, out var match))
            {
                _known[change.FullPath] = identity;
                return match.Path;
            }
            return null;
        }

        private readonly record struct Identity(uint Volume, uint High, uint Low);

        private static Identity? Identify(string path)
        {
            const uint openExisting = 3;
            const uint backupSemantics = 0x02000000;
            const uint openReparsePoint = 0x00200000;
            using var handle = CreateFileW(path, 0, FileShare.ReadWrite | FileShare.Delete, IntPtr.Zero,
                openExisting, backupSemantics | openReparsePoint, IntPtr.Zero);
            if (handle.IsInvalid || !GetFileInformationByHandle(handle, out var info) || info.Links > 1 && !Directory.Exists(path))
                return null;
            return new Identity(info.Volume, info.High, info.Low);
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct FileInformation
        {
            public uint Attributes;
            public System.Runtime.InteropServices.ComTypes.FILETIME Created, Accessed, Written;
            public uint Volume, SizeHigh, SizeLow, Links, High, Low;
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
        private static extern SafeFileHandle CreateFileW(string path, uint access, FileShare share,
            IntPtr security, uint creation, uint flags, IntPtr template);

        [DllImport("kernel32.dll")]
        private static extern bool GetFileInformationByHandle(SafeFileHandle handle, out FileInformation information);
    }
}
