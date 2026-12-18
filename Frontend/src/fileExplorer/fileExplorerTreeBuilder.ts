import { defaults, type Match, SearchQuery } from "../search/SearchQuery";
import type { Entry } from "../search/useFolderEntries";
import { FileExplorerApi } from "../api/fileExplorerApi";
import { FileExplorerTreeNode, TreeNodeType } from "./models/fileExplorerTreeNode";

export class FileExplorerTreeBuilder {
	private readonly fileExplorerApi: FileExplorerApi;

	private readonly nodeLookup = new Map<string, FileExplorerTreeNode>();
	private readonly childrenByNodeId = new Map<string, string[] | Promise<string[]>>();
	private readonly maximumFoldersToPrefetchPerLoad = 10;

	public static readonly rootNodeId = "root";
	public static readonly loadingNodeName = "Loading...";
	public static readonly rootNode = FileExplorerTreeNode.create(FileExplorerTreeBuilder.rootNodeId, "", TreeNodeType.Unknown, true);

	public constructor(showAssets = false) {
		this.fileExplorerApi = new FileExplorerApi(showAssets);
		this.nodeLookup.set(FileExplorerTreeBuilder.rootNodeId, FileExplorerTreeBuilder.rootNode);
	}

	public static filter(entries: Entry[], query: string) {
		const builder = new FileExplorerTreeBuilder();
		const children = new Map<string, string[]>();
		const included = new Set<string>();
		const search = new SearchQuery({ ...defaults, text: query });
		const matches = new Map<string, Match[]>();
		for (const entry of [...entries].reverse()) {
			const found = search.matches(entry.name);
			if (found.length) matches.set(entry.id, found);
			else if (!included.has(entry.id)) continue;
			included.add(entry.parent ?? this.rootNodeId);
			included.add(entry.id);
		}
		children.set(this.rootNodeId, []);
		for (const entry of entries) {
			if (!included.has(entry.id)) continue;
			if (entry.isFolder) children.set(entry.id, []);
			children.get(entry.parent ?? this.rootNodeId)?.push(entry.id);
			builder.nodeLookup.set(entry.id, FileExplorerTreeNode.create(entry.id, entry.name,
				entry.isFolder ? TreeNodeType.Folder : TreeNodeType.Note, entry.isFolder, entry.isAsset));
		}
		for (const [id, ids] of children) builder.childrenByNodeId.set(id, ids);
		return { builder, matches, expanded: [...children.keys()], empty: !included.size };
	}

	public createLoadingNodeData(): FileExplorerTreeNode {
		return FileExplorerTreeNode.create("", FileExplorerTreeBuilder.loadingNodeName, TreeNodeType.Unknown, false);
	}

	public async getNode(nodeId: string): Promise<FileExplorerTreeNode> {
		const existingNode = this.nodeLookup.get(nodeId);
		if (existingNode) {
			return existingNode;
		}

		const node = await this.fileExplorerApi.getNode(nodeId);
		this.nodeLookup.set(nodeId, node);
		return node;
	}

	public async refresh(nodeId: string) {
		const pending = this.childrenByNodeId.get(nodeId);
		if (!pending) return undefined;
		if (!Array.isArray(pending)) await pending.catch(() => undefined);
		this.childrenByNodeId.delete(nodeId);
		return this.getChildren(nodeId);
	}

	public getChildren(nodeId: string): string[] | Promise<string[]> {
		const cachedValue = this.childrenByNodeId.get(nodeId);
		if (cachedValue) {
			return cachedValue;
		}

		return this.ensureChildrenLoaded(nodeId);
	}

	private ensureChildrenLoaded(nodeId: string): Promise<string[]> {
		const cachedValue = this.childrenByNodeId.get(nodeId);

		if (cachedValue) {
			if (Array.isArray(cachedValue)) {
				return Promise.resolve(cachedValue);
			}

			return cachedValue;
		}

		const parentNodeId = nodeId === FileExplorerTreeBuilder.rootNodeId ? undefined : nodeId;

		const loadPromise = this.loadChildren(nodeId, parentNodeId);
		this.childrenByNodeId.set(nodeId, loadPromise);

		return loadPromise;
	}

	private async loadChildren(nodeId: string, parentNodeId?: string): Promise<string[]> {
		try {
			const childNodes = await this.fileExplorerApi.getChildrenNodes(parentNodeId);

			for (const childNode of childNodes) {
				this.nodeLookup.set(childNode.id, childNode);
			}

			const childIds = childNodes.map((childNode) => childNode.id);

			this.childrenByNodeId.set(nodeId, childIds);

			this.prefetchNextLevel(childNodes);

			return childIds;
		} catch (error) {
			this.childrenByNodeId.delete(nodeId);
			throw error;
		}
	}

	private prefetchNextLevel(childNodes: FileExplorerTreeNode[]): void {
		const folderNodesToPrefetch = childNodes
			.filter((childNode) => childNode.isFolder() && childNode.hasChildren)
			.slice(0, this.maximumFoldersToPrefetchPerLoad);

		for (const folderNode of folderNodesToPrefetch) {
			const cachedValue = this.childrenByNodeId.get(folderNode.id);

			if (cachedValue) {
				continue;
			}

			const loadPromise = this.ensureChildrenLoaded(folderNode.id);
			loadPromise.catch(() => {});
		}
	}
}
