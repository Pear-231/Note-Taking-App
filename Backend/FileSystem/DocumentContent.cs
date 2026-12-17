using System.Security.Cryptography;
using System.Text;

namespace Backend.FileSystem
{
    public record DocumentContent(string Text, string Encoding, bool HasPreamble)
    {
        public static string RevisionOf(byte[] bytes) => Convert.ToHexString(SHA256.HashData(bytes));

        private static Encoding Codec(string name, bool preamble) => name switch
        {
            "utf-8" => new UTF8Encoding(preamble, true),
            "utf-16" => new UnicodeEncoding(false, true, true),
            "utf-16BE" => new UnicodeEncoding(true, true, true),
            "utf-32" => new UTF32Encoding(false, true, true),
            "utf-32BE" => new UTF32Encoding(true, true, true),
            _ => throw new ArgumentException("Unsupported document encoding.")
        };

        public static DocumentContent Decode(byte[] bytes)
        {
            using var reader = new StreamReader(new MemoryStream(bytes), new UTF8Encoding(false, true), true);
            reader.Peek();
            var encoding = reader.CurrentEncoding;
            var preamble = encoding.Preamble.Length;
            var text = Codec(encoding.WebName, preamble > 0).GetString(bytes, preamble, bytes.Length - preamble);
            if (text.Contains('\0'))
                throw new IOException("This file contains binary data.");
            return new DocumentContent(text, encoding.WebName, preamble > 0);
        }

        public byte[] Encode()
        {
            if (Text.Contains('\0'))
                throw new ArgumentException("Cannot save binary data.");
            var encoding = Codec(Encoding, HasPreamble);
            return [.. encoding.Preamble, .. encoding.GetBytes(Text)];
        }
    }
}
