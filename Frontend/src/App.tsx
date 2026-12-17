import { useEffect, useState } from "react";
import { FileSystemApi, type FolderState } from "./api/fileSystemApi";
import { FileExplorerTree } from "./fileExplorer/components/FileExplorerTree";
import styles from "./App.module.css";

const api = new FileSystemApi();

function App() {
	const [folder, setFolder] = useState<FolderState | null>(null);
	const [recent, setRecent] = useState<string[]>([]);
	const [warning, setWarning] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [loading, setLoading] = useState(true);
	const [connectionError, setConnectionError] = useState("");
	const [error, setError] = useState("");
	const [name, setName] = useState<string | null>(null);

	useEffect(() => {
		if (busy) return;
		let cancelled = false;
		let timer: number;
		async function refresh() {
			try {
				const current = await api.getCurrent();
				if (cancelled) return;
				setConnectionError("");
				setFolder((previous) => previous?.id === current?.id
					&& previous?.revision === current?.revision
					&& previous?.isUnavailable === current?.isUnavailable ? previous : current);
			} catch {
				if (!cancelled) setConnectionError("Cannot refresh folders. Retrying…");
			} finally {
				if (!cancelled) {
					setLoading(false);
					timer = window.setTimeout(refresh, 1000);
				}
			}
		}

		void refresh();
		return () => {
			cancelled = true;
			window.clearTimeout(timer);
		};
	}, [busy]);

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

	const title = folder?.path.split(/[\\/]/).filter(Boolean).pop();

	return (
		<main className={styles.app}>
			<header className={styles.bar}>
				<img src="/notes.svg" width="18" height="18" alt="" />
			<fieldset disabled={busy || loading}>
				<button onClick={() => setName("")}>New Folder</button>
				<button onClick={() => changeFolder(() => api.open())}>Open Folder</button>
				{recent.length > 0 && (
					<select aria-label="Open Recent" value=""
						onChange={(event) => {
							const path = event.target.value;
							void changeFolder(() => api.openRecent(path));
						}}>
						<option value="" disabled>Open Recent</option>
						{recent.map((path) => <option key={path} value={path}>{path}</option>)}
					</select>
				)}
				{folder && <button onClick={() => changeFolder(() => api.close())}>Close Folder</button>}
			</fieldset>
				<span className={styles.title}>{title ? `${title} — Notes` : "Notes"}</span>
			</header>
			<div className={styles.workspace}>
					<aside className={styles.explorer} aria-label="File Explorer">
					<h2>Explorer</h2>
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
					{folder && <p>{folder.path}</p>}
					{folder?.isUnavailable && <p role="alert">Folder unavailable. Waiting for it to return…</p>}
					{folder && !folder.isUnavailable && <FileExplorerTree key={folder.id} revision={folder.revision} />}
				</aside>
				<section className={styles.editor} aria-label="Editor" />
			</div>
		</main>
	);
}

export default App;
