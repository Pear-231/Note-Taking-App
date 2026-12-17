import { useEffect, useState } from "react";
import { FileSystemApi, type FolderState } from "./api/fileSystemApi";
import { FileExplorerTree } from "./fileExplorer/components/FileExplorerTree";

const api = new FileSystemApi();

function App() {
	const [folder, setFolder] = useState<FolderState | null>(null);
	const [busy, setBusy] = useState(true);
	const [error, setError] = useState("");
	const [name, setName] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		api.getCurrent()
			.then(current => { if (!cancelled) setFolder(current); })
			.catch(error => { if (!cancelled) setError(error.message); })
			.finally(() => { if (!cancelled) setBusy(false); });
		return () => { cancelled = true; };
	}, []);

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
			<fieldset disabled={busy} className="d-flex flex-wrap gap-2 mb-3">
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
			{error && <p role="alert">{error}</p>}
			{folder && <p className="small text-secondary text-break">{folder.path}</p>}
			{folder && <FileExplorerTree key={folder.id} />}
		</main>
	);
}

export default App;
