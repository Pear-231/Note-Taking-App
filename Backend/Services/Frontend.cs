#if NOTES_RELEASE
using Microsoft.AspNetCore.StaticFiles;

namespace Backend.Services
{
    internal static class Frontend
    {
        internal static void Map(WebApplication app)
        {
            var assembly = typeof(Frontend).Assembly;
            var types = new FileExtensionContentTypeProvider();
            foreach (var resource in assembly.GetManifestResourceNames().Where(name => name.StartsWith("Web/", StringComparison.Ordinal)))
            {
                var path = resource[4..].Replace('\\', '/');
                if (!types.TryGetContentType(path, out var type))
                    throw new InvalidOperationException($"Unknown file type for {path}.");
                IResult Serve() => Results.Stream(assembly.GetManifestResourceStream(resource)!, type);
                app.MapGet("/" + path, Serve);
                if (path == "index.html")
                    app.MapGet("/", Serve);
            }
        }
    }
}
#endif
