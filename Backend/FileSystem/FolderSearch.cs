namespace Backend.FileSystem
{
    public class FolderSearch(ActiveFolder folder, FileSystemService files)
    {
        public record Entry(Guid Id, Guid? Parent, string Name, string Relative, bool IsFolder, string? Text, bool IsAsset);
        public record Results(List<Entry> Entries, int Skipped);

        public Results Read(Guid rootId, string? query, CancellationToken cancellation, bool showAssets = false)
        {
            showAssets &= query == null;
            var root = folder.WithRoot(rootId, directory => directory);
            var pending = new Stack<Guid?>();
            pending.Push(null);
            var entries = new List<Entry>();
            var skipped = 0;
            while (pending.TryPop(out var parent))
            {
                cancellation.ThrowIfCancellationRequested();
                FileSystemInfo[] children;
                try
                {
                    if (folder.Find(parent) is not DirectoryInfo directory)
                        continue;
                    children = files.GetChildren(directory, showAssets).ToArray();
                }
                catch (Exception error) when (error is IOException or UnauthorizedAccessException)
                {
                    skipped++;
                    continue;
                }

                foreach (var item in children)
                {
                    cancellation.ThrowIfCancellationRequested();
                    var directory = item is DirectoryInfo;
                    if (!directory && query != null && !DocumentReader.Supports(item.Extension))
                        continue;
                    var id = folder.WithRoot(rootId, _ => folder.GetId(item));
                    if (directory)
                    {
                        pending.Push(id);
                        if (query != null)
                            continue;
                    }
                    var relative = Path.GetRelativePath(root.FullName, item.FullName);
                    string? text = null;
                    if (query != null)
                    {
                        try
                        {
                            var file = DocumentReader.Resolve(root, relative);
                            var content = DocumentContent.Decode(System.IO.File.ReadAllBytes(file.FullName));
                            // A quoted YAML title may contain escapes that disappear in the editor.
                            if (content.Text.Contains(query, StringComparison.OrdinalIgnoreCase)
                                || content.Text.StartsWith("---", StringComparison.Ordinal) && content.Text.Contains('\\'))
                                text = content.Text;
                        }
                        catch (Exception error) when (error is IOException or UnauthorizedAccessException or ArgumentException)
                        {
                            skipped++;
                        }
                    }
                    entries.Add(new Entry(id, parent, item.Name, relative, directory, text, showAssets && folder.IsAsset(item)));
                }
            }
            return folder.WithRoot(rootId, _ => new Results(entries, skipped));
        }
    }
}
