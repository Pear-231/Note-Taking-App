using Backend.FileSystem;
using Backend.Services;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers
{
    [ApiController]
    [Route("api/files/{rootId:guid}/{id:guid}/images")]
    public class ImagesController(ActiveFolder folder, IFileDialogService dialogs) : ControllerBase
    {
        [HttpPost("pick")]
        public async Task<IActionResult> Pick(Guid rootId, Guid id)
        {
            folder.WithRoot(rootId, _ => folder.RequireDocument(id));
            var path = await dialogs.SelectImage();
            if (path == null)
                return new JsonResult(null);

            using var stream = System.IO.File.OpenRead(path);
            return Insert(rootId, id, Path.GetFileName(path), stream);
        }

        [HttpPost]
        public IActionResult Upload(Guid rootId, Guid id, IFormFile image)
        {
            using var stream = image.OpenReadStream();
            return Insert(rootId, id, image.FileName, stream);
        }

        private IActionResult Insert(Guid rootId, Guid id, string name, Stream stream) =>
            folder.WithRoot(rootId, _ =>
            {
                var url = ImageAttachments.Insert(folder.RequireDocument(id), name, stream);
                return new JsonResult(new { url });
            });

        [HttpGet]
        public IActionResult Preview(Guid rootId, Guid id, string relative)
        {
            var image = folder.WithRoot(rootId, root =>
                ImageAttachments.Read(root, folder.RequireDocument(id), relative));
            Response.Headers.XContentTypeOptions = "nosniff";
            Response.Headers.CacheControl = "no-store";
            return File(image.Bytes, image.ContentType);
        }
    }
}
