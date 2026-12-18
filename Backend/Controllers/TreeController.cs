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
        public ActionResult<TreeNode> GetNode(Guid nodeId, bool showAssets = false)
        {
            var item = folder.Find(nodeId);
            return item == null || !showAssets && folder.IsAsset(item) ? NotFound() : CreateNode(item, showAssets);
        }

        [HttpGet("nodes/children")]
        public ActionResult<TreeNode[]> GetChildren([FromQuery] Guid? parentId, bool showAssets = false)
        {
            if (folder.Find(parentId) is not DirectoryInfo directory || !showAssets && folder.IsAsset(directory))
                return Array.Empty<TreeNode>();

            return files.GetChildren(directory, showAssets).Select(item => CreateNode(item, showAssets)).ToArray();
        }

        private TreeNode CreateNode(FileSystemInfo item, bool showAssets)
        {
            var id = folder.GetId(item);
            var node = item is DirectoryInfo directory
                ? TreeNode.Create(id, item.Name, files.HasChildren(directory, showAssets))
                : TreeNode.Create(id, item.Name);
            node.IsAsset = showAssets && folder.IsAsset(item);
            return node;
        }
    }
}
