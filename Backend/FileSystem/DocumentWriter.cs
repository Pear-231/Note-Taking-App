namespace Backend.FileSystem
{
    public record SaveResult(string Revision, bool Conflict);

    public static class DocumentWriter
    {
        public static SaveResult Write(FileInfo file, DocumentContent content, string? expectedRevision)
        {
            if (!file.Extension.Equals(".md", StringComparison.OrdinalIgnoreCase)
                && !file.Extension.Equals(".txt", StringComparison.OrdinalIgnoreCase))
                throw new ArgumentException("Select a Markdown or plain text file.");

            var bytes = content.Encode();
            var revision = DocumentContent.RevisionOf(bytes);
            var temporary = Path.Combine(file.DirectoryName!, Path.GetRandomFileName());
            var staged = false;
            try
            {
                using (var stream = new FileStream(temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                {
                    staged = true;
                    stream.Write(bytes);
                    stream.Flush(true);
                }

                if (expectedRevision == null)
                    File.Move(temporary, file.FullName);
                else
                {
                    file.Refresh();
                    if (!file.Exists || file.Attributes.HasFlag(FileAttributes.ReparsePoint))
                        throw new IOException("The destination is missing or linked. Use Save As.");

                    var current = DocumentContent.RevisionOf(File.ReadAllBytes(file.FullName));
                    if (current == revision)
                        return new SaveResult(revision, false);
                    if (current != expectedRevision)
                        return new SaveResult(current, true);

                    if (!OperatingSystem.IsWindows())
                        File.SetUnixFileMode(temporary, File.GetUnixFileMode(file.FullName));
                    File.Replace(temporary, file.FullName, null);
                }
                staged = false;
                return new SaveResult(revision, false);
            }
            finally
            {
                if (staged)
                    File.Delete(temporary);
            }
        }
    }
}
