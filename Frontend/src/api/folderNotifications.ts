import { HubConnectionBuilder } from "@microsoft/signalr";
import type { FolderState } from "./fileSystemApi";

export type FileChange = { relative: string; previous?: string | null };

export function watchFolder(
	changed: (folder: FolderState | null, parents: string[] | null, changes?: FileChange[]) => void,
	refresh: () => void,
	disconnected: () => void
) {
	const connection = new HubConnectionBuilder()
		.withUrl("/api/changes", { headers: { "X-Notes-App": "1" } })
		.build();
	let stopped = false;
	let timer: number;

	function retry() {
		if (stopped) return;
		disconnected();
		window.clearTimeout(timer);
		timer = window.setTimeout(connect, 2000);
	}

	function connect() {
		connection.start().then(() => {
			if (!stopped) refresh();
		}).catch(retry);
	}

	connection.on("FolderChanged", changed);
	connection.onclose(retry);
	connect();
	return () => {
		stopped = true;
		window.clearTimeout(timer);
		connection.off("FolderChanged", changed);
		void connection.stop();
	};
}
