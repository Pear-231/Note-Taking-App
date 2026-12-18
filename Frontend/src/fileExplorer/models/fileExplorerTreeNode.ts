export enum TreeNodeType {
	Unknown = "Unknown",
	Folder = "Folder",
	Note = "Note",
}

export class FileExplorerTreeNode {
	public constructor(
		public readonly id: string,
		public readonly name: string,
		public readonly treeNodeType: TreeNodeType,
		public readonly hasChildren: boolean,
		public readonly isAsset = false,
	) {}

	public static create(id: string, name: string, treeNodeType: TreeNodeType, hasChildren: boolean, isAsset = false): FileExplorerTreeNode {
		return new FileExplorerTreeNode(id, name, treeNodeType, hasChildren, isAsset);
	}

	public isFolder(): boolean {
		return this.treeNodeType === TreeNodeType.Folder;
	}
}
