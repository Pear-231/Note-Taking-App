using Backend.FileSystem;
using Backend.Services;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers
{
    [ApiController]
    [Route("api/filesystem")]
    public class FileSystemController(ActiveFolder folder, IFileDialogService dialogs) : ControllerBase
    {
        [HttpGet]
        public IActionResult Get() => new JsonResult(folder.Current);

        [HttpGet("recent")]
        public IActionResult Recent() => Ok(new { paths = folder.Recent, warning = folder.Warning });

        [HttpPost("recent")]
        public IActionResult OpenRecent([FromBody] string path)
        {
            folder.OpenRecent(path);
            return Get();
        }

        [HttpPost("open")]
        public async Task<IActionResult> Open()
        {
            var path = await dialogs.SelectFolder("Open Folder");
            if (path != null)
                folder.Open(path);
            return Get();
        }

        [HttpPost("new")]
        public async Task<IActionResult> Create([FromBody] string name)
        {
            var parent = await dialogs.SelectFolder("Select the parent folder");
            if (parent != null)
                folder.Create(parent, name);
            return Get();
        }

        [HttpPost("close")]
        public IActionResult Close()
        {
            folder.Close();
            return Get();
        }
    }
}
