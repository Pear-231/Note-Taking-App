import { FileExplorerTreeNode, TreeNodeType } from "../fileExplorer/models/fileExplorerTreeNode";
import { HttpClient } from "./httpClient";

export type FileExplorerTreeNodeContract = {
	id: string;
	name: string;
	hasChildren: boolean;
	isAsset?: boolean;
	treeNodeType: TreeNodeType;
};

export class FileExplorerApi {
	private readonly httpClient: HttpClient;

	public constructor(private readonly showAssets = false) {
		this.httpClient = new HttpClient();
	}

	public async getNode(nodeId: string): Promise<FileExplorerTreeNode> {
		const response = await this.httpClient.getJson<FileExplorerTreeNodeContract>(`/api/tree/nodes/${nodeId}${this.showAssets ? "?showAssets=true" : ""}`);
		return FileExplorerTreeNode.create(response.id, response.name, response.treeNodeType, response.hasChildren, response.isAsset);
	}

	public async getChildrenNodes(parentId?: string): Promise<FileExplorerTreeNode[]> {
		const params = new URLSearchParams();
		if (parentId) params.set("parentId", parentId);
		if (this.showAssets) params.set("showAssets", "true");
		const url = "/api/tree/nodes/children" + (params.size ? "?" + params : "");
		const response = await this.httpClient.getJson<FileExplorerTreeNodeContract[]>(url);
		return response.map((treeNode) => FileExplorerTreeNode.create(treeNode.id, treeNode.name, treeNode.treeNodeType, treeNode.hasChildren, treeNode.isAsset));
	}
}
