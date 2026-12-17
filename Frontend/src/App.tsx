import { useEffect, useEffectEvent, useLayoutEffect, useState } from "react";
import { FileSystemApi, type FolderState } from "./api/fileSystemApi";
import { watchFolder, type FileChange } from "./api/folderNotifications";
import { FilesApi } from "./api/filesApi";
import { Command } from "./commands/Command";
import { CommandService } from "./commands/CommandService";
import { EditorArea } from "./editors/EditorArea";
import { EditorManager } from "./editors/EditorManager";
import { TextDocument } from "./editors/TextDocument";
import { ExplorerPanel } from "./ExplorerPanel";
import { FileExplorerTree } from "./fileExplorer/components/FileExplorerTree";
import { MainMenu } from "./MainMenu";
import styles from "./App.module.css";

const api = new FileSystemApi();

function App() {
	const [visible, setVisible] = useState(true);
	const [folder, setFolder] = useState<FolderState | null>(null);
	const [manager, setManager] = useState(() => new EditorManager(new FilesApi("")));

	function selectFolder(current: FolderState | null, reconnect = false) {
		if (current?.id !== folder?.id) {
			const files = new FilesApi(current?.id ?? "");
			if (reconnect && current && current.path === folder?.path) manager.reconnect(files);
			else setManager(new EditorManager(files));
		}
		setFolder(current);
	}
	useEffect(() => {
		if (folder?.path) return manager.trackSession(folder.path);
	}, [manager, folder?.path]);

	const [recent, setRecent] = useState<string[]>([]);
	const [warning, setWarning] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [loading, setLoading] = useState(true);
	const [connectionError, setConnectionError] = useState("");
	const [error, setError] = useState("");
	const [name, setName] = useState<string | null>(null);

	const [parents, setParents] = useState<string[] | null>(null);
	const synchronise = useEffectEvent((current: FolderState | null, changes?: FileChange[]) => {
		if (current?.path !== folder?.path && (manager.hasChanges || manager.saving)) {
			if (!busy) setConnectionError("Folder changed elsewhere. Your unsaved edits are still open. Copy them before switching folders.");
			return false;
		}
		if (current && current.id === folder?.id) manager.synchronise(changes);
		selectFolder(current, true);
		return true;
	});
	const [generation, setGeneration] = useState(0);

	useEffect(() => {
		let cancelled = false;
		let sequence = 0;
		function apply(current: FolderState | null, changed: string[] | null, changes?: FileChange[]) {
			if (cancelled || !synchronise(current, changed ? changes : undefined)) return;
			sequence++;
			setConnectionError("");
			setLoading(false);
			setParents(changed);
			if (!changed) setGeneration(value => value + 1);
		}

		async function refresh() {
			const request = ++sequence;
			try {
				const current = await api.getCurrent();
				if (!cancelled && request === sequence) apply(current, null);
			} catch {
				if (!cancelled) {
					setConnectionError("Cannot load folders.");
					setLoading(false);
				}
			}
		}

		void refresh();
		const stop = watchFolder(apply, refresh, () => setConnectionError("Connection lost. Reconnecting…"));
		return () => {
			cancelled = true;
			stop();
		};
	}, []);

	useEffect(() => {
		let cancelled = false;
		api.getRecent().then((result) => {
			if (!cancelled) {
				setRecent(result.paths);
				setWarning(result.warning);
			}
		}).catch(() => {
			if (!cancelled) setWarning("Could not load recent folders.");
		});
		return () => { cancelled = true; };
	}, [folder?.id]);

	async function changeFolder(action: () => Promise<FolderState | null>) {
		if (!await manager.prepareClose()) return;
		const version = manager.snapshot();
		setVisible(true);
		setBusy(true);
		setError("");
		try {
			const current = await action();
			if (current?.id !== folder?.id && manager.snapshot() !== version && !await manager.prepareClose()) {
				setConnectionError("Folder changed. Copy your unsaved edits before switching folders.");
				return;
			}
			setConnectionError("");
			selectFolder(current);
			setName(null);
		} catch (error) {
			setError(error instanceof Error ? error.message : "Could not change folder.");
		} finally {
			setBusy(false);
		}
	}

	function newFolder() {
		setVisible(true);
		setName("");
	}

	const [commands] = useState(() => new CommandService());
	const disabled = busy || loading;
	const create = new Command("New Folder", newFolder, disabled);
	const open = new Command("Open Folder", () => changeFolder(() => api.open()), disabled, "Ctrl+O");
	const close = new Command("Close Folder", () => changeFolder(() => api.close()), disabled || !folder);
	const toggle = new Command(visible ? "Hide Explorer" : "Show Explorer", () => setVisible(!visible), false, "Ctrl+B");
	const copyFolder = new Command("Copy Folder Path", async () => {
		try {
			if (folder) await navigator.clipboard.writeText(folder.path);
		} catch {
			setError("Could not copy the folder path.");
		}
	}, !folder);
	const openRecent = recent.map((path, index) => new Command(path, () => changeFolder(() => api.openRecent(path)),
		disabled, undefined, index === 0 ? "Open Recent" : undefined));
	useLayoutEffect(() => commands.register([open, close, toggle, copyFolder]));
	useEffect(() => {
		const handle = (event: KeyboardEvent) => commands.handleShortcut(event);
		window.addEventListener("keydown", handle);
		return () => window.removeEventListener("keydown", handle);
	}, [commands]);
	const title = folder?.path.split(/[\\/]/).filter(Boolean).pop();

	return (
		<main className={styles.app}>
			<header className={styles.bar}>
				<img src="/notes.svg" width="18" height="18" alt="" />
				<MainMenu commands={commands} menus={{
					File: ["New File", folder ? "New Folder" : create, "Add", open, ...openRecent, "Save", "Save As", "Save All", "Close Tab", "Close All", close],
					Edit: ["Undo", "Redo", "Cut", "Copy", "Paste", "Select All", "Find", "Rename", "Delete", copyFolder],
					Insert: ["Image"],
					View: [toggle, "Collapse All"],
				}} />
				<span className={styles.title}>{title ? `${title} — Notes` : "Notes"}</span>
				<button className={styles.toggle} aria-label="Toggle Explorer" title="Toggle Explorer"
					aria-pressed={visible} onClick={toggle.run}>
					<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
						<rect x="1.5" y="2" width="13" height="12" rx="1" />
						<path d="M6 2v12" />
						{visible && <path d="M3 4h1.5v8H3z" fill="currentColor" />}
					</svg>
				</button>
			</header>
			<div className={styles.workspace}>
				<ExplorerPanel visible={visible}>
					{!folder && !loading && name === null && (
						<div className={styles.empty}>
							<p>No folder open</p>
							<button disabled={disabled} onClick={open.run}>Open Folder</button>
							<button disabled={disabled} onClick={create.run}>New Folder</button>
						</div>
					)}
					{name !== null && (
						<form onSubmit={(event) => {
							event.preventDefault();
							if (!busy && name.trim()) void changeFolder(() => api.create(name.trim()));
						}}>
							<input autoFocus required disabled={busy} aria-label="Folder name" placeholder="Folder name"
								value={name} onChange={(event) => setName(event.target.value)} />
							<button disabled={busy || !name.trim()}>Choose Location</button>
							<button type="button" disabled={busy} onClick={() => setName(null)}>Cancel</button>
						</form>
					)}
					{warning && <p role="status">{warning}</p>}
					{connectionError && <p role="status">{connectionError}</p>}
					{error && <p role="alert">{error}</p>}
					{folder?.isUnavailable && <p role="alert">Folder unavailable. Waiting for it to return…</p>}
					{folder && !folder.isUnavailable && (
						<FileExplorerTree commands={commands} show={() => setVisible(true)} key={folder.id} folder={folder} revision={generation} parents={parents}
							onOpen={(id, name) => {
								if (TextDocument.supports(name)) manager.open(id, name);
							}} />
					)}
				</ExplorerPanel>
				<EditorArea commands={commands} manager={manager} />
			</div>
		</main>
	);
}

export default App;
