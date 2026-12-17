import { asyncDataLoaderFeature, hotkeysCoreFeature, selectionFeature } from "@headless-tree/core";
import { useTree } from "@headless-tree/react";
import cn from "classnames";
import { useMemo } from "react";
import { FileExplorerTreeNode } from "../models/fileExplorerTreeNode";
import { FileExplorerTreeBuilder } from "../fileExplorerTreeBuilder";
import styles from "./FileExplorerTree.module.css";

export function FileExplorerTree() {
	const fileExplorerTreeBuilder = useMemo(() => new FileExplorerTreeBuilder(), []);

	const tree = useTree<FileExplorerTreeNode>({
		initialState: { expandedItems: [FileExplorerTreeBuilder.rootNodeId] },
		rootItemId: FileExplorerTreeBuilder.rootNodeId,
		getItemName: (item) => item.getItemData().name,
		isItemFolder: (item) => item.getId() === FileExplorerTreeBuilder.rootNodeId || item.getItemData().isFolder(),
		createLoadingItemData: () => fileExplorerTreeBuilder.createLoadingNodeData(),
		dataLoader: {
			getItem: (nodeId) => fileExplorerTreeBuilder.getNode(nodeId),
			getChildren: (nodeId) => fileExplorerTreeBuilder.getChildren(nodeId),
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
