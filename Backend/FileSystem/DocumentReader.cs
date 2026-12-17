namespace Backend.FileSystem
{
    public record Document(Guid Id, string Name, string Path, string Relative, string Text, string Encoding, bool HasPreamble, string Revision);

    public class DocumentReader(ActiveFolder folder)
    {
        internal static bool Supports(string extension) =>
            extension.Equals(".md", StringComparison.OrdinalIgnoreCase) || extension.Equals(".txt", StringComparison.OrdinalIgnoreCase);

        public Document Read(Guid rootId, Guid? id, string? relative) =>
            folder.WithRoot(rootId, root =>
            {
                var file = id.HasValue ? folder.RequireDocument(id.Value) : Resolve(root, relative);
                if (file == null || !file.Exists)
                    throw new IOException("This file is no longer available.");

                if (!Supports(file.Extension))
                    throw new IOException("Only Markdown and plain text files can be opened.");

                var bytes = File.ReadAllBytes(file.FullName);
                var content = DocumentContent.Decode(bytes);
                var inside = ActiveFolder.IsInside(file, root);
                if (inside)
                    folder.Documents.Remember(file, root);
                return new Document(id ?? folder.GetId(file), file.Name, file.FullName,
                    inside ? Path.GetRelativePath(root.FullName, file.FullName) : "", content.Text, content.Encoding,
                    content.HasPreamble, DocumentContent.RevisionOf(bytes));
            });

        internal static FileInfo Resolve(DirectoryInfo root, string? relative)
        {
            if (string.IsNullOrWhiteSpace(relative) || Path.IsPathRooted(relative))
                throw new ArgumentException("Select a file inside the open folder.");

            var path = root.FullName;
            foreach (var part in relative.Split(['/', '\\']))
            {
                if (part.Length == 0 || part.EndsWith('.') || part.EndsWith(' ') || part.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0)
                    throw new ArgumentException("Invalid file path.");
                path = Path.Combine(path, part);
                if (File.GetAttributes(path).HasFlag(FileAttributes.ReparsePoint))
                    throw new IOException("Linked paths cannot be opened.");
            }
            return new FileInfo(path);
        }
    }
}
