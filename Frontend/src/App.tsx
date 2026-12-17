import { useEffect, useState } from "react";
import { FileSystemApi, type FolderState } from "./api/fileSystemApi";
import { FileExplorerTree } from "./fileExplorer/components/FileExplorerTree";

const api = new FileSystemApi();

function App() {
	const [folder, setFolder] = useState<FolderState | null>(null);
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
				setFolder(previous => previous?.id === current?.id && previous?.revision === current?.revision ? previous : current);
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

	return (
		<main className="p-3">
			<fieldset disabled={busy || loading} className="d-flex flex-wrap gap-2 mb-3">
				<button className="btn btn-sm btn-outline-secondary" onClick={() => setName("")}>New Folder</button>
				<button className="btn btn-sm btn-primary" onClick={() => changeFolder(() => api.open())}>Open Folder</button>
				{folder && <button className="btn btn-sm btn-light" onClick={() => changeFolder(() => api.close())}>Close Folder</button>}
			</fieldset>
			{name !== null && (
				<form className="d-flex gap-2 mb-3" onSubmit={(event) => {
					event.preventDefault();
					if (!busy && name.trim()) void changeFolder(() => api.create(name.trim()));
				}}>
					<input autoFocus required disabled={busy} aria-label="Folder name" placeholder="Folder name"
						value={name} onChange={(event) => setName(event.target.value)} />
					<button className="btn btn-sm btn-primary" disabled={busy || !name.trim()}>Choose Location</button>
					<button type="button" className="btn btn-sm btn-light" disabled={busy} onClick={() => setName(null)}>Cancel</button>
				</form>
			)}
			{connectionError && <p role="status">{connectionError}</p>}
			{error && <p role="alert">{error}</p>}
			{folder && <p className="small text-secondary text-break">{folder.path}</p>}
			{folder && <FileExplorerTree key={folder.id} revision={folder.revision} />}
		</main>
	);
}

export default App;
