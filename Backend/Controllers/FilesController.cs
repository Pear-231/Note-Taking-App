using Backend.FileSystem;
using Microsoft.AspNetCore.Mvc;
using System.Diagnostics;

namespace Backend.Controllers
{
    [ApiController]
    [Route("api/files/{rootId:guid}")]
    public class FilesController(ActiveFolder folder, FileOperations files) : ControllerBase
    {
        public record CreateRequest(Guid? ParentId, string Name, bool IsFolder);
        public record MoveRequest(Guid? ParentId);

        [HttpGet("document")]
        public Document Read(Guid rootId, [FromServices] DocumentReader reader, Guid? id, string? relative) =>
            reader.Read(rootId, id, relative);

        public record SaveRequest(DocumentContent Content, string Revision);

        [HttpPost("{id:guid}/save")]
        public SaveResult Save(Guid rootId, Guid id, SaveRequest request) =>
            folder.WithRoot(rootId, root =>
            {
                var file = folder.Require(id) as FileInfo ?? throw new IOException("Select a file.");
                var result = DocumentWriter.Write(file, request.Content, request.Revision);
                if (!result.Conflict)
                    folder.Documents.Remember(file, root);
                return result;
            });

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
        public Guid Move(Guid rootId, Guid id, MoveRequest request) =>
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

                var item = folder.Require(id);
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
                var path = folder.Require(id).FullName;
                return new { path, relative = Path.GetRelativePath(root.FullName, path) };
            });

        private DirectoryInfo Parent(DirectoryInfo root, Guid? id) =>
            id == null ? root : folder.Require(id.Value) as DirectoryInfo ?? throw new IOException("Select a folder.");
    }
}
