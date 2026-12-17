import { asyncDataLoaderFeature, hotkeysCoreFeature, selectionFeature } from "@headless-tree/core";
import { useTree } from "@headless-tree/react";
import { type Dispatch, type SetStateAction, useEffect, useMemo, useState } from "react";
import { FileExplorerTreeNode } from "../models/fileExplorerTreeNode";
import { FileExplorerTreeBuilder } from "../fileExplorerTreeBuilder";
import styles from "./FileExplorerTree.module.css";

export function FileExplorerTree({ revision = 0, parents }: { revision?: number; parents?: string[] | null }) {
	const [expandedItems, setExpandedItems] = useState([FileExplorerTreeBuilder.rootNodeId]);

	return <Tree key={revision} parents={parents} expandedItems={expandedItems} setExpandedItems={setExpandedItems} />;
}

type TreeProps = {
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

function TreeItems({ parents, expandedItems, setExpandedItems, onError }: TreeProps & { onError: (message: string) => void }) {
	const fileExplorerTreeBuilder = useMemo(() => new FileExplorerTreeBuilder(), []);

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

	return (
		<div
			{...tree.getContainerProps()}
			className={styles.tree}>
			{tree.getItems().map((item) => (
				<button
					{...item.getProps()}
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
}
