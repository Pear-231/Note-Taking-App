using System.Text.Json;

namespace Backend.FileSystem
{
    public class RecentFolders(string settingsPath)
    {
        private record Settings(string? LastOpen, string[] Paths);

        private Settings _settings = new(null, []);

        public IReadOnlyList<string> Paths => _settings.Paths;

        public string? Load()
        {
            if (File.Exists(settingsPath))
            {
                var settings = JsonSerializer.Deserialize<Settings>(File.ReadAllText(settingsPath));
                if (settings?.Paths != null)
                    _settings = settings;
            }

            return _settings.LastOpen;
        }

        public void Save(string? current)
        {
            var paths = current == null ? Paths.ToArray() : Paths.Prepend(current)
                .Distinct(OperatingSystem.IsWindows() ? StringComparer.OrdinalIgnoreCase : StringComparer.Ordinal)
                .Take(10).ToArray();
            _settings = new Settings(current, paths);
            Directory.CreateDirectory(Path.GetDirectoryName(settingsPath)!);
            var temporaryPath = settingsPath + ".tmp";
            File.WriteAllText(temporaryPath, JsonSerializer.Serialize(_settings));
            File.Move(temporaryPath, settingsPath, true);
        }
    }
}
