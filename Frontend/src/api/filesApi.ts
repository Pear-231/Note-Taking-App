import { HttpClient } from "./httpClient";

export type DocumentContent = { text: string; encoding: string; hasPreamble: boolean };

export type DocumentData = {
	id: string;
	name: string;
	path: string;
	relative: string;
	text: string;
	revision?: string;
	encoding?: string;
	hasPreamble?: boolean;
};

export type AddResult = {
	added: { id: string; name: string }[];
	errors: string[];
	warnings: string[];
};

export class FilesApi {
	private readonly url: string;

	public constructor(rootId: string, private readonly client = new HttpClient()) {
		this.url = `/api/files/${rootId}`;
	}

	public read(id: string, relative?: string) {
		const query = new URLSearchParams(relative ? { relative } : { id });
		return this.client.getJson<DocumentData>(`${this.url}/document?${query}`);
	}

	public save(id: string, content: DocumentContent, revision: string) {
		return this.client.postJson<{ revision: string; conflict: boolean }>(`${this.url}/${id}/save`, { content, revision });
	}

	public insertImage(id: string, image?: File) {
		const url = `${this.url}/${id}/images`;
		if (!image) return this.client.postJson<{ url: string } | null>(url + "/pick");
		const body = new FormData();
		body.append("image", image);
		return this.client.postForm<{ url: string }>(url, body);
	}

	public imageUrl(id: string, relative: string) {
		return `${this.url}/${id}/images?${new URLSearchParams({ relative })}`;
	}

	public saveAs(name: string, content: DocumentContent, openPaths: string[], sourceId?: string) {
		return this.client.postJson<DocumentData | null>(`${this.url}/save-as`, { name, content, openPaths, sourceId });
	}

	public add(parentId: string | null) {
		return this.client.postJson<AddResult>(`${this.url}/add`, { parentId });
	}

	public create(parentId: string | null, name: string, isFolder: boolean) {
		return this.client.postJson<string>(`${this.url}/create`, { parentId, name, isFolder });
	}

	public rename(id: string, name: string) {
		return this.client.postJson<string>(`${this.url}/${id}/rename`, name);
	}

	public move(id: string, parentId: string | null) {
		return this.client.postJson<string>(`${this.url}/${id}/move`, { parentId });
	}

	public recycle(id: string) {
		return this.client.postJson<boolean>(`${this.url}/${id}/recycle`);
	}

	public reveal(id: string) {
		return this.client.postJson<boolean>(`${this.url}/${id}/reveal`);
	}

	public getPath(id: string) {
		return this.client.getJson<{ path: string; relative: string }>(`${this.url}/${id}/path`);
	}
}
