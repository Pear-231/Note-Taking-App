import { asyncDataLoaderFeature, hotkeysCoreFeature, selectionFeature } from "@headless-tree/core";
import { useTree } from "@headless-tree/react";
import cn from "classnames";
import { type Dispatch, type SetStateAction, useMemo, useState } from "react";
import { FileExplorerTreeNode } from "../models/fileExplorerTreeNode";
import { FileExplorerTreeBuilder } from "../fileExplorerTreeBuilder";
import styles from "./FileExplorerTree.module.css";

export function FileExplorerTree({ revision = 0 }: { revision?: number }) {
	const [expandedItems, setExpandedItems] = useState([FileExplorerTreeBuilder.rootNodeId]);

	return <Tree key={revision} expandedItems={expandedItems} setExpandedItems={setExpandedItems} />;
}

type TreeProps = {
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

function TreeItems({ expandedItems, setExpandedItems, onError }: TreeProps & { onError: (message: string) => void }) {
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
		indent: 20,
		features: [asyncDataLoaderFeature, selectionFeature, hotkeysCoreFeature],
	});

	return (
		<div
			{...tree.getContainerProps()}
			className={styles.tree}>
			{tree.getItems().map((item) => (
				<button
					{...item.getProps()}
					key={item.getId()}
					className={styles.treeButton}
					style={{ paddingLeft: `${item.getItemMeta().level * 20}px` }}>
					<div
						className={cn(styles.treeItem, {
							[styles.focused]: item.isFocused(),
							[styles.expanded]: item.isExpanded(),
							[styles.selected]: item.isSelected(),
							[styles.folder]: item.isFolder(),
						})}>
						{item.getItemName()}
						{item.isLoading() && " (loading...)"}
					</div>
				</button>
			))}
		</div>
	);
}
