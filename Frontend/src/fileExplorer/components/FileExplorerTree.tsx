import { asyncDataLoaderFeature, hotkeysCoreFeature, selectionFeature } from "@headless-tree/core";
import { useTree } from "@headless-tree/react";
import cn from "classnames";
import { useMemo, useState } from "react";
import { FileExplorerTreeNode } from "../models/fileExplorerTreeNode";
import { FileExplorerTreeBuilder } from "../fileExplorerTreeBuilder";
import styles from "./FileExplorerTree.module.css";

export function FileExplorerTree() {
	const [error, setError] = useState("");

	if (error) {
		return (
			<div role="alert">
				<p>{error}</p>
				<button onClick={() => {
					setError("");
				}}>Retry</button>
			</div>
		);
	}

	return <Tree onError={setError} />;
}

function Tree({ onError }: { onError: (message: string) => void }) {
	const fileExplorerTreeBuilder = useMemo(() => new FileExplorerTreeBuilder(), []);

	const tree = useTree<FileExplorerTreeNode>({
		initialState: { expandedItems: [FileExplorerTreeBuilder.rootNodeId] },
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
