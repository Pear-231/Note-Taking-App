using Backend.FileSystem;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers
{
    [ApiController]
    [Route("api/files/{rootId:guid}/search")]
    public class SearchController(FolderSearch search) : ControllerBase
    {
        [HttpGet]
        public FolderSearch.Results Search(Guid rootId, string? query, CancellationToken cancellation) =>
            search.Read(rootId, query, cancellation);
    }
}
