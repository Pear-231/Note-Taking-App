import { useEffect, useState } from "react";
import { FileSystemApi, type FolderState } from "./api/fileSystemApi";
import { FileExplorerTree } from "./fileExplorer/components/FileExplorerTree";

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

	return (
		<main className="p-3">
			<fieldset disabled={busy || loading} className="d-flex flex-wrap gap-2 mb-3">
				<button className="btn btn-sm btn-outline-secondary" onClick={() => setName("")}>New Folder</button>
				<button className="btn btn-sm btn-primary" onClick={() => changeFolder(() => api.open())}>Open Folder</button>
				{recent.length > 0 && (
					<select className="form-select form-select-sm w-auto mw-100" aria-label="Open Recent" value=""
						onChange={(event) => {
							const path = event.target.value;
							void changeFolder(() => api.openRecent(path));
						}}>
						<option value="" disabled>Open Recent</option>
						{recent.map((path) => <option key={path} value={path}>{path}</option>)}
					</select>
				)}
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
			{warning && <p role="status">{warning}</p>}
			{connectionError && <p role="status">{connectionError}</p>}
			{error && <p role="alert">{error}</p>}
			{folder && <p className="small text-secondary text-break">{folder.path}</p>}
			{folder?.isUnavailable && <p role="alert">Folder unavailable. Waiting for it to return…</p>}
			{folder && !folder.isUnavailable && <FileExplorerTree key={folder.id} revision={folder.revision} />}
		</main>
	);
}

export default App;
