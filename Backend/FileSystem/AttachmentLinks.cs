using Markdig;
using Markdig.Syntax;
using Markdig.Syntax.Inlines;
using System.Text;

namespace Backend.FileSystem
{
    internal static class AttachmentLinks
    {
        private static readonly MarkdownPipeline _pipeline = new MarkdownPipelineBuilder().UsePreciseSourceLocation().Build();

        public static IEnumerable<string> Missing(DirectoryInfo root, FileInfo note)
        {
            var content = DocumentContent.Decode(File.ReadAllBytes(note.FullName));
            var links = Markdown.Parse(content.Text, _pipeline).Descendants<LinkInline>();
            foreach (var url in links.Select(link => link.Url).OfType<string>().Distinct())
            {
                var path = url.Split('#', '?')[0];
                if (path.Length == 0 || Path.IsPathRooted(path) || Uri.TryCreate(path, UriKind.Absolute, out _))
                    continue;

                if (!Exists(root, note.DirectoryName!, path))
                    yield return url;
            }
        }

        private static bool Exists(DirectoryInfo root, string directory, string path)
        {
            try
            {
                var fullPath = Path.GetFullPath(Uri.UnescapeDataString(path), directory);
                var relative = Path.GetRelativePath(root.FullName, fullPath);
                return relative == "." || DocumentReader.Resolve(root, relative).Exists || Directory.Exists(fullPath);
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException or ArgumentException)
            {
                return false;
            }
        }

        internal static void SaveCopy(FileInfo? source, FileInfo destination, DocumentContent content, string? revision)
        {
            string? staged = null;
            try
            {
                if (source != null && FileOperations.Assets(source) is string assets &&
                    destination.Extension.Equals(".md", StringComparison.OrdinalIgnoreCase))
                {
                    var target = Path.ChangeExtension(destination.FullName, ".assets");
                    if (Path.Exists(target))
                        throw new IOException("An attachment folder already exists. Choose another name.");

                    staged = Path.Combine(destination.DirectoryName!, Path.GetRandomFileName());
                    CopyDirectory(new DirectoryInfo(assets), staged);
                    Directory.Move(staged, target);
                    staged = target;
                    content = content with { Text = Update(content.Text, Path.GetFileName(assets), Path.GetFileName(target)) };
                }

                if (DocumentWriter.Write(destination, content, revision).Conflict)
                    throw new IOException("The destination changed. Choose Save As again.");
                staged = null;
            }
            finally
            {
                if (staged != null && Directory.Exists(staged))
                    Directory.Delete(staged, true);
            }
        }

        private static void CopyDirectory(DirectoryInfo directory, string target)
        {
            Directory.CreateDirectory(target);
            foreach (var item in directory.EnumerateFileSystemInfos())
            {
                if (item.Attributes.HasFlag(FileAttributes.ReparsePoint))
                    throw new IOException("Cannot copy linked attachments.");
                var path = Path.Combine(target, item.Name);
                if (item is DirectoryInfo child)
                    CopyDirectory(child, path);
                else
                    File.Copy(item.FullName, path);
            }
        }

        public static void Rename(string source, string destination, string assets, string target)
        {
            var bytes = File.ReadAllBytes(source);
            var content = DocumentContent.Decode(bytes);
            var original = content.Text;
            var updated = Update(original, Path.GetFileName(assets), Path.GetFileName(target));
            var temporary = Path.Combine(Path.GetDirectoryName(source)!, Path.GetRandomFileName());
            var staged = false;
            try
            {
                if (updated != original)
                {
                    using var output = File.Open(temporary, FileMode.CreateNew, FileAccess.Write);
                    staged = true;
                    output.Write((content with { Text = updated }).Encode());
                }

                Directory.Move(assets, target);
                try
                {
                    File.Move(source, destination);
                    if (staged)
                    {
                        try
                        {
                            if (!File.ReadAllBytes(destination).SequenceEqual(bytes))
                                throw new IOException("The note changed during rename.");
                            File.Replace(temporary, destination, null);
                            staged = false;
                        }
                        catch
                        {
                            File.Move(destination, source);
                            throw;
                        }
                    }
                }
                catch
                {
                    Directory.Move(target, assets);
                    throw;
                }
            }
            finally
            {
                if (staged)
                    File.Delete(temporary);
            }
        }

        private static string Update(string text, string previous, string next)
        {
            var document = Markdown.Parse(text, _pipeline);
            var result = new StringBuilder(text);
            var links = document.Descendants<LinkInline>()
                .Select(link => link.Reference?.UrlSpan ?? link.UrlSpan)
                .Distinct().OrderByDescending(span => span.Start);
            foreach (var span in links)
            {
                if (span.Start < 0 || span.End < span.Start)
                    continue;
                var start = span.Start;
                var url = text.Substring(start, span.Length);
                if (url.StartsWith('<'))
                {
                    start++;
                    url = url[1..];
                }
                if (url.StartsWith("./", StringComparison.Ordinal))
                {
                    start += 2;
                    url = url[2..];
                }
                var slash = url.IndexOf('/');
                if (slash <= 0 || !Uri.UnescapeDataString(url[..slash]).Equals(previous, StringComparison.OrdinalIgnoreCase))
                    continue;
                result.Remove(start, slash).Insert(start, Uri.EscapeDataString(next));
            }
            return result.ToString();
        }
    }
}
