using Backend.Contracts;
using Backend.FileSystem;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers
{
    [ApiController]
    [Route("api/tree")]
    public class TreeController(ActiveFolder folder, FileSystemService files) : ControllerBase
    {
        [HttpGet("nodes/{nodeId:guid}")]
        public ActionResult<TreeNode> GetNode(Guid nodeId)
        {
            var item = folder.Find(nodeId);
            return item == null ? NotFound() : CreateNode(item);
        }

        [HttpGet("nodes/children")]
        public ActionResult<TreeNode[]> GetChildren([FromQuery] Guid? parentId)
        {
            if (folder.Find(parentId) is not DirectoryInfo directory)
                return Array.Empty<TreeNode>();

            return files.GetChildren(directory).Select(CreateNode).ToArray();
        }

        private TreeNode CreateNode(FileSystemInfo item)
        {
            var id = folder.GetId(item);
            return item is DirectoryInfo directory
                ? TreeNode.Create(id, item.Name, files.HasChildren(directory))
                : TreeNode.Create(id, item.Name);
        }
    }
}
