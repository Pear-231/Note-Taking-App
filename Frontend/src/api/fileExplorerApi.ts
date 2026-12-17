import { FileExplorerTreeNode, TreeNodeType } from "../fileExplorer/models/fileExplorerTreeNode";
import { HttpClient } from "./httpClient";

export type FileExplorerTreeNodeContract = {
	id: string;
	name: string;
	hasChildren: boolean;
	treeNodeType: TreeNodeType;
};

export class FileExplorerApi {
	private readonly httpClient: HttpClient;

	public constructor() {
		this.httpClient = new HttpClient();
	}

	public async getNode(nodeId: string): Promise<FileExplorerTreeNode> {
		const response = await this.httpClient.getJson<FileExplorerTreeNodeContract>(`/api/tree/nodes/${nodeId}`);
		return FileExplorerTreeNode.create(response.id, response.name, response.treeNodeType, response.hasChildren);
	}

	public async getChildrenNodes(parentId?: string): Promise<FileExplorerTreeNode[]> {
		const url = parentId ? `/api/tree/nodes/children?parentId=${parentId}` : `/api/tree/nodes/children`;
		const response = await this.httpClient.getJson<FileExplorerTreeNodeContract[]>(url);
		return response.map((treeNode) => FileExplorerTreeNode.create(treeNode.id, treeNode.name, treeNode.treeNodeType, treeNode.hasChildren));
	}
}
