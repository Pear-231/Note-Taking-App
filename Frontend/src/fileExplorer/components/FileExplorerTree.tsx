import { asyncDataLoaderFeature, hotkeysCoreFeature, selectionFeature } from "@headless-tree/core";
import { useTree } from "@headless-tree/react";
import { type Dispatch, type SetStateAction, useEffect, useMemo, useState } from "react";
import { FilesApi } from "../../api/filesApi";
import type { FolderState } from "../../api/fileSystemApi";
import { ContextMenu, type MenuAction } from "./ContextMenu";
import { FileExplorerTreeNode } from "../models/fileExplorerTreeNode";
import { FileExplorerTreeBuilder } from "../fileExplorerTreeBuilder";
import styles from "./FileExplorerTree.module.css";

export function FileExplorerTree({ folder, revision = 0, parents }: { folder?: FolderState; revision?: number; parents?: string[] | null }) {
	const [expandedItems, setExpandedItems] = useState([FileExplorerTreeBuilder.rootNodeId]);

	return <Tree folder={folder} key={revision} parents={parents} expandedItems={expandedItems} setExpandedItems={setExpandedItems} />;
}

type TreeProps = {
	folder?: FolderState;
	parents?: string[] | null;
	expandedItems: string[];
	setExpandedItems: Dispatch<SetStateAction<string[]>>;
};

function Tree(props: TreeProps) {
	const [error, setError] = useState("");

	if (error) {
		return (
			<div role="alert">
				<p>{error}</p>
				<button onClick={() => setError("")}>Retry</button>
			</div>
		);
	}

	return <TreeItems {...props} onError={setError} />;
}

function TreeItems({ folder, parents, expandedItems, setExpandedItems, onError }: TreeProps & { onError: (message: string) => void }) {
	const fileExplorerTreeBuilder = useMemo(() => new FileExplorerTreeBuilder(), []);

	const [message, setMessage] = useState("");
	const [menu, setMenu] = useState<{ x: number; y: number; id: string | null } | null>(null);
	const files = useMemo(() => new FilesApi(folder?.id ?? ""), [folder?.id]);

	const tree = useTree<FileExplorerTreeNode>({
		state: { expandedItems },
		setExpandedItems,
		rootItemId: FileExplorerTreeBuilder.rootNodeId,
		getItemName: (item) => item.getItemData().name,
		isItemFolder: (item) => item.getId() === FileExplorerTreeBuilder.rootNodeId || item.getItemData().isFolder(),
		createLoadingItemData: () => fileExplorerTreeBuilder.createLoadingNodeData(),
		dataLoader: {
			getItem: (nodeId) => fileExplorerTreeBuilder.getNode(nodeId),
			getChildren: async (nodeId) => {
				try {
					return await fileExplorerTreeBuilder.getChildren(nodeId);
				} catch (error) {
					onError(error instanceof Error ? error.message : "Could not load folder.");
					return [];
				}
			},
		},
		indent: 14,
		features: [asyncDataLoaderFeature, selectionFeature, hotkeysCoreFeature],
	});

	useEffect(() => {
		if (!parents) return;
		for (const id of parents) {
			fileExplorerTreeBuilder.refresh(id).then(async (children) => {
				if (!children) return;
				const nodes = await Promise.all(children.map(child => fileExplorerTreeBuilder.getNode(child)));
				for (const node of nodes)
					tree.getItemInstance(node.id).updateCachedData(node, true);
				tree.getItemInstance(id).updateCachedChildrenIds(children);
			}).catch((error) => onError(error.message));
		}
	}, [parents, tree, fileExplorerTreeBuilder, onError]);

	async function perform(action: () => Promise<unknown>) {
		setMessage("");
		try {
			await action();
		} catch (error) {
			setMessage(error instanceof Error ? error.message : "File operation failed.");
		}
	}

	function actions(id: string | null): MenuAction[] {
		const copy = async (relative: boolean) => {
			const path = id ? await files.getPath(id) : { path: folder!.path, relative: "." };
			await navigator.clipboard.writeText(relative ? path.relative : path.path);
		};
		return [
			{ label: "Copy Path", run: () => perform(() => copy(false)) },
			{ label: "Copy Relative Path", run: () => perform(() => copy(true)) },
		];
	}

	const rows = (
		<div
			{...tree.getContainerProps()}
			className={styles.tree}>
			{tree.getItems().map((item) => (
				<button
					{...item.getProps()}
					data-id={item.getId()}
					key={item.getId()}
					className={styles.treeButton}
					title={item.getItemName()}>
					<span className={styles.guides} style={{ width: item.getItemMeta().level * 14 }} />
					<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor">
						{item.isFolder() && <path d={item.isExpanded() ? "M4 6l4 4 4-4" : "M6 4l4 4-4 4"} strokeWidth="1.4" />}
					</svg>
					<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
						{item.isFolder() ? (
							<path fill="var(--folder)" d={item.isExpanded()
								? "M1 3h5l2 2h6v1H3l-2 7z M4 7h12l-2 6H2z"
								: "M1 3h5l2 2h7v8H1z"} />
						) : (
							<path fill="none" stroke="currentColor" d="M3.5 1.5h6l3 3v10h-9z M9.5 1.5v3h3 M5.5 8h5 M5.5 10.5h4" />
						)}
					</svg>
					<span className={styles.name}>{item.getItemName()}</span>
				</button>
			))}
		</div>
	);

	if (!folder) return rows;
	return (
		<div className={styles.root} onContextMenu={event => {
			event.preventDefault();
			const id = (event.target as HTMLElement).closest<HTMLElement>("[data-id]")?.dataset.id ?? null;
			tree.setSelectedItems(id ? [id] : []);
			if (id) tree.getItemInstance(id).setFocused();
			setMenu({ x: event.clientX, y: event.clientY, id });
		}}>
			{message && <p role="alert">{message}</p>}
			<details open>
				<summary title={folder.path}>{folder.path.split(/[\\/]/).filter(Boolean).pop()}</summary>
				{rows}
			</details>
			{menu && <ContextMenu {...menu} close={() => setMenu(null)} actions={actions(menu.id)} />}
		</div>
	);
}
