import { useEffect, useState } from "react";
import { HttpClient } from "../api/httpClient";

export type Entry = {
	id: string;
	parent: string | null;
	name: string;
	relative: string;
	isFolder: boolean;
	isAsset?: boolean;
	text: string | null;
};

type Results = { entries: Entry[]; skipped: number };
const client = new HttpClient();

export function useFolderEntries(root: string | undefined, revision: number, parents?: string[] | null, query?: string, showAssets = false) {
	const url = root ? `/api/files/${root}/search` + (query ? "?" + new URLSearchParams({ query }) : showAssets ? "?showAssets=true" : "") : "";
	const [response, setResponse] = useState<{ url: string; version?: number; data?: Results; error?: string }>();
	useEffect(() => {
		if (!url) return;
		const controller = new AbortController();
		const timer = setTimeout(async () => {
			try {
				const data = await client.getJson<Results>(url, controller.signal);
				if (!controller.signal.aborted) setResponse(previous => ({ url, data, version: (previous?.version ?? 0) + 1 }));
			} catch {
				if (!controller.signal.aborted) setResponse({ url, error: "Could not search the folder." });
			}
		}, 160);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [url, revision, parents]);
	return response?.url === url ? response : undefined;
}
