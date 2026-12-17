using Markdig;
using Markdig.Syntax;
using Markdig.Syntax.Inlines;
using System.Text;

namespace Backend.FileSystem
{
    internal static class AttachmentLinks
    {
        private static readonly MarkdownPipeline _pipeline = new MarkdownPipelineBuilder().UsePreciseSourceLocation().Build();
        private static readonly UTF8Encoding _encoding = new(false, true);

        public static void Rename(string source, string destination, string assets, string target)
        {
            // Decode bytes directly to preserve the original BOM and line endings.
            var original = _encoding.GetString(File.ReadAllBytes(source));
            var updated = Update(original, Path.GetFileName(assets), Path.GetFileName(target));
            var temporary = Path.Combine(Path.GetDirectoryName(source)!, Path.GetRandomFileName());
            var staged = false;
            try
            {
                if (updated != original)
                {
                    using var output = File.Open(temporary, FileMode.CreateNew, FileAccess.Write);
                    staged = true;
                    output.Write(_encoding.GetBytes(updated));
                }

                Directory.Move(assets, target);
                try
                {
                    File.Move(source, destination);
                    if (staged)
                    {
                        try
                        {
                            if (!_encoding.GetString(File.ReadAllBytes(destination)).Equals(original))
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
