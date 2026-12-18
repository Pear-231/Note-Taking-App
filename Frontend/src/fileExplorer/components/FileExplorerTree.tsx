import { asyncDataLoaderFeature, hotkeysCoreFeature, selectionFeature } from "@headless-tree/core";
import { useTree } from "@headless-tree/react";
import { type Dispatch, Fragment, type SetStateAction, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FilesApi } from "../../api/filesApi";
import type { FolderState } from "../../api/fileSystemApi";
import { Command } from "../../commands/Command";
import type { CommandService } from "../../commands/CommandService";
import type { Match } from "../../search/SearchQuery";
import { useFolderEntries } from "../../search/useFolderEntries";
import { ContextMenu } from "../../shared/ContextMenu";
import { FileIcon } from "../../shared/FileIcon";
import { FileExplorerTreeNode } from "../models/fileExplorerTreeNode";
import { FileExplorerTreeBuilder } from "../fileExplorerTreeBuilder";
import { ExplorerToolbar } from "./ExplorerToolbar";
import styles from "./FileExplorerTree.module.css";

const indent = 14;

function highlightedName(name: string, matches?: Match[]) {
	if (!matches?.length) return name;
	return <>
		{matches.map(({ start, end }, index) => (
			<Fragment key={start}>
				{name.slice(matches[index - 1]?.end ?? 0, start)}
				<mark>{name.slice(start, end)}</mark>
			</Fragment>
		))}
		{name.slice(matches[matches.length - 1].end)}
	</>;
}

type ExplorerProps = {
	activeId?: string;
	showAssets?: boolean;
	commands?: CommandService;
	show?: () => void;
	folder?: FolderState;
	parents?: string[] | null;
	onRecycle?: (id: string) => Promise<boolean>;
	onOpen?: (id: string, name: string) => void;
};

export function FileExplorerTree({ revision = 0, filter = "", ...props }: ExplorerProps & { filter?: string; revision?: number }) {
	const [expandedItems, setExpandedItems] = useState([FileExplorerTreeBuilder.rootNodeId]);

	const response = useFolderEntries(filter ? props.folder?.id : undefined, revision, props.parents, undefined, props.showAssets);
	const entries = response?.data?.entries;
	const result = useMemo(() => entries && FileExplorerTreeBuilder.filter(entries, filter), [entries, filter]);
	return <>
		{!filter ? <Tree {...props} key={`${revision}:${props.showAssets}`} expandedItems={expandedItems} setExpandedItems={setExpandedItems} />
			: !result ? <p role="status">{response?.error ?? "Filtering…"}</p>
			: <FilteredTree {...props} key={`${response?.version}:${filter}`} parents={null} result={result} />}
	</>;
}

function FilteredTree({ result, ...props }: ExplorerProps & { result: ReturnType<typeof FileExplorerTreeBuilder.filter> }) {
	const [expandedItems, setExpandedItems] = useState(result.expanded);
	return <Tree {...props} builder={result.builder} matches={result.matches} noMatches={result.empty} expandedItems={expandedItems} setExpandedItems={setExpandedItems} />;
}

type TreeProps = ExplorerProps & {
	builder?: FileExplorerTreeBuilder;
	noMatches?: boolean;
	matches?: Map<string, Match[]>;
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

function TreeItems({ builder, activeId, matches, noMatches, showAssets, commands, show, folder, onOpen, onRecycle, parents, expandedItems, setExpandedItems, onError }: TreeProps & { onError: (message: string) => void }) {
	const fileExplorerTreeBuilder = useMemo(() => builder ?? new FileExplorerTreeBuilder(showAssets), [builder, showAssets]);

	const [focused, setFocused] = useState<string | null>(null);
	useEffect(() => {
		function focus(event: FocusEvent) {
			if (!(event.target instanceof HTMLElement) || event.target.closest("nav")) return;
			setFocused(event.target.closest<HTMLElement>("[data-id]")?.dataset.id ?? null);
		}
		document.addEventListener("focusin", focus);
		return () => document.removeEventListener("focusin", focus);
	}, []);

	const details = useRef<HTMLDetailsElement>(null);
	const [editing, setEditing] = useState<{ renameId?: string; parent: string | null; isFolder: boolean; name: string } | null>(null);
	const [cutId, setCutId] = useState<string | null>(null);
	const [adding, setAdding] = useState(false);
	const [saving, setSaving] = useState(false);
	const [message, setMessage] = useState("");
	const [menu, setMenu] = useState<{ x: number; y: number; id: string | null } | null>(null);
	const files = useMemo(() => new FilesApi(folder?.id ?? ""), [folder?.id]);

	const [selectedItems, setSelectedItems] = useState<string[]>([]);
	const tree = useTree<FileExplorerTreeNode>({
		state: { expandedItems, selectedItems },
		setSelectedItems: update => setSelectedItems(previous =>
			(typeof update === "function" ? update(previous) : update).slice(-1)
		),
		setExpandedItems,
		rootItemId: FileExplorerTreeBuilder.rootNodeId,
		onPrimaryAction: item => {
			if (!item.isFolder() && !item.isLoading() && !item.getItemData().isAsset) onOpen?.(item.getId(), item.getItemName());
		},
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
		indent,
		features: [asyncDataLoaderFeature, selectionFeature, hotkeysCoreFeature],
	});

	const refresh = useCallback(async (id: string) => {
		const children = await fileExplorerTreeBuilder.refresh(id);
		if (!children) return;
		const nodes = await Promise.all(children.map(child => fileExplorerTreeBuilder.getNode(child)));
		for (const node of nodes)
			tree.getItemInstance(node.id).updateCachedData(node, true);
		tree.getItemInstance(id).updateCachedChildrenIds(children);
	}, [tree, fileExplorerTreeBuilder]);

	useEffect(() => {
		for (const id of parents ?? []) void refresh(id).catch(error => onError(error.message));
	}, [parents, refresh, onError]);

	async function perform(action: () => Promise<unknown>) {
		setMessage("");
		try {
			await action();
		} catch (error) {
			setMessage(error instanceof Error ? error.message : "File operation failed.");
		}
	}

	function destination(id: string | null) {
		if (!id) return null;
		const item = tree.getItemInstance(id);
		const parent = item.isFolder() ? id : item.getParent()?.getId();
		return parent && parent !== FileExplorerTreeBuilder.rootNodeId ? parent : null;
	}

	function add(parent: string | null) {
		show?.();
		setAdding(true);
		void perform(async () => {
			const result = await files.add(parent);
			if (!details.current) return;
			setMessage([...result.errors, ...result.warnings].join("\n"));
			if (!result.added.length) return;
			details.current.open = true;
			if (parent) tree.getItemInstance(parent).expand();
			for (const file of result.added) onOpen?.(file.id, file.name);
			await refresh(parent ?? FileExplorerTreeBuilder.rootNodeId);
			tree.setSelectedItems([result.added.at(-1)!.id]);
		}).finally(() => setAdding(false));
	}

	function startCreate(parent: string | null, isFolder: boolean) {
		if (!builder) show?.();
		if (details.current) details.current.open = true;
		if (parent) tree.getItemInstance(parent).expand();
		setMessage("");
		setEditing({ parent, isFolder, name: "" });
	}

	function startRename(id: string) {
		const item = tree.getItemInstance(id);
		setMessage("");
		setEditing({ renameId: id, parent: id, name: item.getItemName(), isFolder: item.isFolder() });
	}

	function input(parent: string | null, level: number) {
		if (!editing || editing.parent !== parent) return null;
		return (
			<div className={styles.editRow} style={{ paddingLeft: "min(" + (level * indent + 42) + "px, 55%)" }}>
				<input autoFocus className={styles.input}
					onFocus={event => {
						const extension = editing.name.lastIndexOf(".");
						event.target.setSelectionRange(0, !editing.isFolder && extension > 0 ? extension : editing.name.length);
					}}
					aria-label={editing.renameId ? "Rename" : editing.isFolder ? "New folder name" : "New file name"}
					value={editing.name} readOnly={saving}
					onChange={event => setEditing({ ...editing, name: event.target.value })}
					onBlur={() => { if (!saving) setEditing(null); }}
					onKeyDown={event => {
						event.stopPropagation();
						if (saving || event.nativeEvent.isComposing) return;
						if (event.key === "Escape") {
							setEditing(null);
							requestAnimationFrame(() => {
								if (document.activeElement === document.body) tree.updateDomFocus();
							});
						}
						if (event.key !== "Enter" || !editing.name.trim()) return;
						setSaving(true);
						void perform(async () => {
							const id = editing.renameId
								? await files.rename(editing.renameId, editing.name)
								: await files.create(parent, editing.name, editing.isFolder);
							if (builder && !editing.renameId) show?.();
							if (!editing.isFolder && !editing.renameId) onOpen?.(id, editing.name.includes(".") ? editing.name : editing.name + ".md");
							tree.setSelectedItems([id]);
							setEditing(null);
						}).finally(() => setSaving(false));
					}} />
			</div>
		);
	}

	function paste(parent: string | null) {
		if (!cutId || cutId === parent) return;
		void perform(async () => {
			const moved = await files.move(cutId, parent);
			setCutId(null);
			if (parent) tree.getItemInstance(parent).expand();
			tree.setSelectedItems([moved]);
		});
	}

	function recycle(id: string) {
		const item = tree.getItemInstance(id);
		const extra = item.isFolder() ? " and all its contents" : " and any associated attachments";
		if (!window.confirm(`Move "${item.getItemName()}"${extra} to the Recycle Bin?`)) return;
		void perform(async () => {
			setSaving(true);
			try {
				if (!await (onRecycle ? onRecycle(id) : files.recycle(id))) return;
			} finally {
				setSaving(false);
			}
			if (cutId === id) setCutId(null);
			tree.setSelectedItems([]);
		});
	}

	function actions(id: string | null, context = false) {
		const copy = async (relative: boolean) => {
			const path = id ? await files.getPath(id) : { path: folder!.path, relative: "." };
			await navigator.clipboard.writeText(relative ? path.relative : path.path);
		};
		const parent = destination(id);
		const blocked = saving || adding || !!editing || !!(id && tree.getItemInstance(id).getItemData()?.isAsset);
		const inactive = blocked || (!context && !focused);
		const create = !id || tree.getItemInstance(id).isFolder();
		return {
			add: new Command("Add", () => add(parent), blocked),
			file: new Command("New File", () => startCreate(parent, false), blocked),
			folder: new Command("New Folder", () => startCreate(parent, true), blocked),
			cut: new Command("Cut", () => setCutId(id), inactive || !id, "Ctrl+X"),
			paste: new Command("Paste", () => paste(parent), inactive || !cutId || cutId === parent, "Ctrl+V"),
			rename: new Command("Rename", () => id && startRename(id), inactive || !id, "F2"),
			remove: new Command("Delete", () => id && recycle(id), inactive || !id, "Delete"),
			reveal: new Command("Reveal in File Explorer", () => id && perform(() => files.reveal(id)), !id),
			copy: new Command("Copy Path", () => perform(() => copy(false))),
			relative: new Command("Copy Relative Path", () => perform(() => copy(true))),
			create,
		};
	}

	function contextActions(id: string | null) {
		const item = actions(id, true);
		return [
			item.create ? [item.file, item.folder, item.add] : [],
			[...(id ? [item.cut] : []), ...(item.create ? [item.paste] : [])],
			id ? [item.rename, item.remove] : [],
			[...(id ? [item.reveal] : []), item.copy, item.relative],
		];
	}

	const target = tree.getItems().find(item => item.getId() === (focused ?? selectedItems[0]));
	const current = actions(target?.getId() ?? null);
	const collapse = new Command("Collapse All", () => {
		setExpandedItems([FileExplorerTreeBuilder.rootNodeId]);
		tree.setSelectedItems([]);
		setEditing(null);
	}, saving);
	useLayoutEffect(() => commands?.register([
		current.file, current.folder, current.add, current.cut, current.paste, current.rename, current.remove, collapse,
	], "[role=treeitem]"));

	useLayoutEffect(() => {
		const panel = details.current?.closest("aside") ?? details.current?.parentElement;
		if (!panel) return;
		function openMenu(event: MouseEvent) {
			if (!(event.target instanceof Element) || event.target.closest("input, textarea, [role=menu]")) return;
			event.preventDefault();
			const id = event.target.closest<HTMLElement>("[data-id]")?.dataset.id ?? null;
			tree.setSelectedItems(id ? [id] : []);
			if (id) tree.getItemInstance(id).setFocused();
			setMenu({ x: event.clientX, y: event.clientY, id });
		}
		panel.addEventListener("contextmenu", openMenu);
		return () => panel.removeEventListener("contextmenu", openMenu);
	}, [tree]);

	const rows = (
		<div
			{...tree.getContainerProps()}
			className={styles.tree}>
			{input(null, 0)}
			{tree.getItems().map((item) => (
				<Fragment key={item.getId()}>
					{editing?.renameId !== item.getId() && (
						<button
							{...item.getProps()}
							aria-label={item.getItemName()}
							aria-current={activeId === item.getId() ? "page" : undefined}
							data-asset={item.getItemData()?.isAsset}
							data-cut={cutId === item.getId()}
							data-id={item.getId()}
							className={styles.treeButton}
							title={item.getItemName()}>
							<span className={styles.guides} style={{ width: item.getItemMeta().level * indent }} />
							<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor">
								{item.isFolder() && <path d={item.isExpanded() ? "M4 6l4 4 4-4" : "M6 4l4 4-4 4"} strokeWidth="1.4" />}
							</svg>
							{item.isFolder() ? (
								<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
									<path fill="var(--folder)" d={item.isExpanded()
										? "M1 3h5l2 2h6v1H3l-2 7z M4 7h12l-2 6H2z"
										: "M1 3h5l2 2h7v8H1z"} />
								</svg>
							) : <FileIcon name={item.getItemName()} />}
							<span className={styles.name}>{highlightedName(item.getItemName(), matches?.get(item.getId()))}</span>
						</button>
					)}
					{input(item.getId(), item.getItemMeta().level + (editing?.renameId ? 0 : 1))}
				</Fragment>
			))}
		</div>
	);

	if (!folder) return rows;
	return (
		<div className={styles.root} onKeyDown={event => {
			if (event.key === "Escape" && !editing && !menu) setCutId(null);
		}}>
			<ExplorerToolbar file={current.file} folder={current.folder} collapse={collapse} />
			{adding && <p role="status">Adding files…</p>}
			{message && <div className={styles.message} role="alert">
				{message}
				<button onClick={() => setMessage("")}>Dismiss</button>
			</div>}
			<details ref={details} open>
				<summary title={folder.path}>
					<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor">
						<path d="M6 4l4 4-4 4" strokeWidth="1.4" />
					</svg>
					<span>{folder.path.split(/[\\/]/).filter(Boolean).pop()}</span>
				</summary>
				{noMatches && !editing && <p role="status">No matching files or folders</p>}
				{rows}
			</details>
			{menu && <ContextMenu {...menu} close={() => setMenu(null)} actions={contextActions(menu.id)} />}
		</div>
	);
}
