using System.Text;

namespace Backend.FileSystem
{
    public record Document(Guid Id, string Name, string Path, string Relative, string Text, string Encoding, bool HasPreamble);

    public class DocumentReader(ActiveFolder folder)
    {
        public Document Read(Guid rootId, Guid? id, string? relative) =>
            folder.WithRoot(rootId, root =>
            {
                var file = id.HasValue ? folder.Require(id.Value) as FileInfo : Resolve(root, relative);
                if (file == null || !file.Exists)
                    throw new IOException("This file is no longer available.");

                if (!file.Extension.Equals(".md", StringComparison.OrdinalIgnoreCase)
                    && !file.Extension.Equals(".txt", StringComparison.OrdinalIgnoreCase))
                    throw new IOException("Only Markdown and plain text files can be opened.");

                using var reader = new StreamReader(file.FullName, new UTF8Encoding(false, true), true);
                var text = reader.ReadToEnd();
                if (text.Contains('\0'))
                    throw new IOException("This file contains binary data.");

                folder.Documents.Remember(file, root);
                return new Document(folder.GetId(file), file.Name, file.FullName,
                    Path.GetRelativePath(root.FullName, file.FullName), text, reader.CurrentEncoding.WebName,
                    !reader.CurrentEncoding.Preamble.IsEmpty);
            });

        private static FileInfo Resolve(DirectoryInfo root, string? relative)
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
