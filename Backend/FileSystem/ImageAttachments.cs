namespace Backend.FileSystem
{
    public static class ImageAttachments
    {
        public static string Insert(FileInfo note, string name, Stream source)
        {
            if (!note.Extension.Equals(".md", StringComparison.OrdinalIgnoreCase))
                throw new ArgumentException("Select a Markdown note.");
            if (name != Path.GetFileName(name) || name.Contains('\\') || name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0)
                throw new ArgumentException("Invalid image name.");

            var type = Inspect(source, name);
            var folder = Path.ChangeExtension(note.FullName, ".assets");
            var directory = Directory.CreateDirectory(folder);
            if (directory.Attributes.HasFlag(FileAttributes.ReparsePoint))
                throw new IOException("Cannot modify linked attachments.");

            var extension = Path.GetExtension(name);
            var stem = Path.GetFileNameWithoutExtension(name);
            if (string.IsNullOrWhiteSpace(stem))
                stem = "Image";
            for (var index = 0; ; index++)
            {
                var file = index == 0 ? stem + extension : $"{stem} ({index}){extension}";
                var path = Path.Combine(folder, file);
                if (Path.Exists(path))
                    continue;
                using var output = File.Open(path, FileMode.CreateNew, FileAccess.Write);
                try
                {
                    output.Write(type.Header);
                    source.CopyTo(output);
                    output.Flush();
                }
                catch
                {
                    output.Dispose();
                    File.Delete(path);
                    throw;
                }
                return Uri.EscapeDataString(directory.Name) + "/" + Uri.EscapeDataString(file);
            }
        }

        public static (byte[] Bytes, string ContentType) Read(DirectoryInfo root, FileInfo note, string relative)
        {
            if (!note.Extension.Equals(".md", StringComparison.OrdinalIgnoreCase) || Path.IsPathRooted(relative))
                throw new ArgumentException("Invalid image reference.");
            var path = Path.GetFullPath(relative, note.DirectoryName!);
            if (!ActiveFolder.IsInside(note, root))
            {
                root = new DirectoryInfo(Path.ChangeExtension(note.FullName, ".assets"));
                if (!root.Exists || root.Attributes.HasFlag(FileAttributes.ReparsePoint))
                    throw new IOException("Attachments unavailable.");
            }
            var file = DocumentReader.Resolve(root, Path.GetRelativePath(root.FullName, path));
            using var stream = file.OpenRead();
            var type = Inspect(stream, file.Name);
            stream.Position = 0;
            var bytes = new byte[stream.Length];
            stream.ReadExactly(bytes);
            return (bytes, type.ContentType);
        }

        private static (byte[] Header, string ContentType) Inspect(Stream source, string name)
        {
            var header = new byte[8];
            if (source.ReadAtLeast(header, header.Length, false) == header.Length)
            {
                var bytes = header.AsSpan();
                switch (Path.GetExtension(name).ToLowerInvariant())
                {
                    case ".png" when bytes.SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }):
                        return (header, "image/png");
                    case ".jpg" or ".jpeg" when bytes.StartsWith(new byte[] { 255, 216, 255 }):
                        return (header, "image/jpeg");
                    case ".gif" when bytes.StartsWith("GIF87a"u8) || bytes.StartsWith("GIF89a"u8):
                        return (header, "image/gif");
                }
            }
            throw new ArgumentException("Choose a PNG, JPEG or GIF image.");
        }
    }
}
