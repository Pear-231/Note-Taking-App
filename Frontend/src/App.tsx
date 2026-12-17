import { useEffect, useState } from "react";
import { FileSystemApi, type FolderState } from "./api/fileSystemApi";
import { watchFolder } from "./api/folderNotifications";
import { ExplorerPanel } from "./ExplorerPanel";
import { FileExplorerTree } from "./fileExplorer/components/FileExplorerTree";
import { MainMenu } from "./MainMenu";
import styles from "./App.module.css";

const api = new FileSystemApi();

function App() {
	const [visible, setVisible] = useState(true);
	const [folder, setFolder] = useState<FolderState | null>(null);
	const [recent, setRecent] = useState<string[]>([]);
	const [warning, setWarning] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [loading, setLoading] = useState(true);
	const [connectionError, setConnectionError] = useState("");
	const [error, setError] = useState("");
	const [name, setName] = useState<string | null>(null);

	const [parents, setParents] = useState<string[] | null>(null);
	const [generation, setGeneration] = useState(0);

	useEffect(() => {
		let cancelled = false;
		let sequence = 0;
		function apply(current: FolderState | null, changed: string[] | null) {
			sequence++;
			setConnectionError("");
			setFolder(current);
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
		setVisible(true);
		setBusy(true);
		setError("");
		try {
			const current = await action();
			setFolder(current);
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

	const openFolder = () => changeFolder(() => api.open());
	const disabled = busy || loading;
	const title = folder?.path.split(/[\\/]/).filter(Boolean).pop();

	return (
		<main className={styles.app}>
			<header className={styles.bar}>
				<img src="/notes.svg" width="18" height="18" alt="" />
				<MainMenu menus={{
					File: [
						{ label: "New Folder", disabled, run: newFolder },
						{ label: "Open Folder", disabled, run: openFolder },
						{ label: "Close Folder", disabled: disabled || !folder, run: () => changeFolder(() => api.close()) },
						...recent.map((path, index) => ({ heading: index === 0 ? "Open Recent" : undefined, label: path, disabled, run: () => changeFolder(() => api.openRecent(path)) })),
					],
					Edit: [{
						label: "Copy Folder Path",
						disabled: !folder,
						run: async () => {
							try {
								if (folder) await navigator.clipboard.writeText(folder.path);
							} catch {
								setError("Could not copy the folder path.");
							}
						},
					}],
					View: [{ label: visible ? "Hide Explorer" : "Show Explorer", run: () => setVisible(!visible) }],
				}} />
				<span className={styles.title}>{title ? `${title} — Notes` : "Notes"}</span>
				<button className={styles.toggle} aria-label="Toggle Explorer" title="Toggle Explorer"
					aria-pressed={visible} onClick={() => setVisible(!visible)}>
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
							<button disabled={disabled} onClick={openFolder}>Open Folder</button>
							<button disabled={disabled} onClick={newFolder}>New Folder</button>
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
						<details key={folder.id} open className={styles.root}>
							<summary title={folder.path}>{title}</summary>
							<FileExplorerTree revision={generation} parents={parents} />
						</details>
					)}
				</ExplorerPanel>
				<section className={styles.editor} aria-label="Editor">
					<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
						<path d="M3 2h18v14l-6 6H3z M15 22v-6h6 M7 8h10 M7 13h6" />
					</svg>
				</section>
			</div>
		</main>
	);
}

export default App;
