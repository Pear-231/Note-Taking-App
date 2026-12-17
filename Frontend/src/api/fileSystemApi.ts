import { HttpClient } from "./httpClient";

export type FolderState = {
	id: string;
	path: string;
	revision: number;
	isUnavailable: boolean;
};

export class FileSystemApi {
	public constructor(private readonly httpClient = new HttpClient()) {}

	public getCurrent() {
		return this.httpClient.getJson<FolderState | null>("/api/filesystem");
	}

	public getRecent() {
		return this.httpClient.getJson<{ paths: string[]; warning: string | null }>("/api/filesystem/recent");
	}

	public openRecent(path: string) {
		return this.httpClient.postJson<FolderState | null>("/api/filesystem/recent", path);
	}

	public open() {
		return this.httpClient.postJson<FolderState | null>("/api/filesystem/open");
	}

	public create(name: string) {
		return this.httpClient.postJson<FolderState | null>("/api/filesystem/new", name);
	}

	public close() {
		return this.httpClient.postJson<null>("/api/filesystem/close");
	}
}
