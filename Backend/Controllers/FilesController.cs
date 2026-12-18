using Backend.FileSystem;
using Backend.Services;
using Microsoft.AspNetCore.Mvc;
using System.Diagnostics;

namespace Backend.Controllers
{
    [ApiController]
    [Route("api/files/{rootId:guid}")]
    public class FilesController(ActiveFolder folder, FileOperations files) : ControllerBase
    {
        public record CreateRequest(Guid? ParentId, string Name, bool IsFolder);
        public record DestinationRequest(Guid? ParentId);

        [HttpGet("document")]
        public Document Read(Guid rootId, [FromServices] DocumentReader reader, Guid? id, string? relative) =>
            reader.Read(rootId, id, relative);

        public record SaveRequest(DocumentContent Content, string Revision);

        [HttpPost("{id:guid}/save")]
        public SaveResult Save(Guid rootId, Guid id, SaveRequest request) =>
            folder.WithRoot(rootId, root =>
            {
                var file = folder.RequireDocument(id);
                var result = DocumentWriter.Write(file, request.Content, request.Revision);
                if (!result.Conflict && ActiveFolder.IsInside(file, root))
                    folder.Documents.Remember(file, root);
                return result;
            });

        public record SaveAsRequest(string Name, DocumentContent Content, string[] OpenPaths, Guid? SourceId = null);

        [HttpPost("save-as")]
        public async Task<IActionResult> SaveAs(Guid rootId, SaveAsRequest request,
            [FromServices] IFileDialogService dialogs, [FromServices] DocumentReader reader)
        {
            var name = folder.WithRoot(rootId, _ => Path.GetFileName(request.Name));
            var path = await dialogs.SaveFile(name);
            if (path == null)
                return new JsonResult(null);

            var file = new FileInfo(path);
            ActiveFolder.ValidateDestination(file);
            if (request.OpenPaths.Contains(file.FullName, StringComparer.OrdinalIgnoreCase))
                throw new IOException("This file is open. Choose a different name or use Save.");

            var revision = file.Exists ? DocumentContent.RevisionOf(System.IO.File.ReadAllBytes(file.FullName)) : null;
            return folder.WithRoot(rootId, root =>
            {
                HttpContext.RequestAborted.ThrowIfCancellationRequested();
                ActiveFolder.ValidateDestination(file);
                var source = request.SourceId is Guid sourceId ? folder.RequireDocument(sourceId) : null;
                AttachmentLinks.SaveCopy(source, file, request.Content, revision);
                var id = folder.RegisterCopy(file, root);
                return Ok(reader.Read(rootId, id, null));
            });
        }

        public record AddedFile(Guid Id, string Name);
        public record AddResult(List<AddedFile> Added, List<string> Errors, List<string> Warnings);

        [HttpPost("add")]
        public async Task<AddResult> Add(Guid rootId, DestinationRequest request, [FromServices] IFileDialogService dialogs)
        {
            folder.WithRoot(rootId, root => Parent(root, request.ParentId));
            var selection = await dialogs.SelectFiles();
            var result = new AddResult([], [], []);
            foreach (var path in selection)
            {
                HttpContext.RequestAborted.ThrowIfCancellationRequested();
                try
                {
                    var added = folder.WithRoot(rootId, root =>
                    {
                        var copy = files.Add(Parent(root, request.ParentId), new FileInfo(path));
                        return new AddedFile(folder.GetId(copy), copy.Name);
                    });
                    result.Added.Add(added);
                }
                catch (Exception error) when (error is IOException or UnauthorizedAccessException or ArgumentException)
                {
                    result.Errors.Add($"{Path.GetFileName(path)}: {error.Message}");
                }
            }
            foreach (var note in result.Added.Where(item => item.Name.EndsWith(".md", StringComparison.OrdinalIgnoreCase)))
            {
                try
                {
                    var missing = folder.WithRoot(rootId, root =>
                        AttachmentLinks.Missing(root, folder.RequireDocument(note.Id)).ToArray());
                    foreach (var url in missing)
                        result.Warnings.Add($"{note.Name}: missing or inaccessible link to {url}");
                }
                catch (Exception error) when (error is IOException or UnauthorizedAccessException or ArgumentException)
                {
                    result.Warnings.Add($"{note.Name}: could not check links. {error.Message}");
                }
            }
            return result;
        }

        [HttpPost("create")]
        public Guid Create(Guid rootId, CreateRequest request) =>
            folder.WithRoot(rootId, root => folder.GetId(files.Create(Parent(root, request.ParentId), request.Name, request.IsFolder)));

        [HttpPost("{id:guid}/rename")]
        public Guid Rename(Guid rootId, Guid id, [FromBody] string name) =>
            folder.WithRoot(rootId, root =>
            {
                var item = folder.Require(id);
                var parent = Directory.GetParent(item.FullName) ?? throw new IOException("Missing parent folder.");
                return folder.GetId(files.Move(item, parent, name));
            });

        [HttpPost("{id:guid}/move")]
        public Guid Move(Guid rootId, Guid id, DestinationRequest request) =>
            folder.WithRoot(rootId, root =>
            {
                var item = folder.Require(id);
                return folder.GetId(files.Move(item, Parent(root, request.ParentId), item.Name));
            });

        [HttpPost("{id:guid}/recycle")]
        public bool Recycle(Guid rootId, Guid id) =>
            folder.WithRoot(rootId, root =>
            {
                files.Recycle(folder.Require(id));
                return true;
            });

        [HttpPost("{id:guid}/reveal")]
        public bool Reveal(Guid rootId, Guid id) =>
            folder.WithRoot(rootId, root =>
            {
                if (!OperatingSystem.IsWindows())
                    throw new PlatformNotSupportedException("Reveal in File Explorer requires Windows.");

                var item = folder.Find(id) ?? folder.RequireDocument(id);
                var explorer = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe");
                using var process = Process.Start(new ProcessStartInfo(explorer, $"/select,\"{item.FullName}\"")
                {
                    UseShellExecute = false
                });
                return process != null;
            });

        [HttpGet("{id:guid}/path")]
        public object GetPath(Guid rootId, Guid id) =>
            folder.WithRoot(rootId, root =>
            {
                var path = folder.Find(id)?.FullName ?? throw new IOException("This item is no longer available.");
                return new { path, relative = Path.GetRelativePath(root.FullName, path) };
            });

        private DirectoryInfo Parent(DirectoryInfo root, Guid? id) =>
            id == null ? root : folder.Require(id.Value) as DirectoryInfo ?? throw new IOException("Select a folder.");
    }
}
