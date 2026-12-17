import { FilesApi, type DocumentData } from "../api/filesApi";

export class TextDocument {
	private request = 0;
	public text = "";
	public path = "";
	public relative = "";
	public error = "";
	public loading = false;
	public scrollTop = 0;
	public scrollLeft = 0;
	public selectionStart = 0;
	public selectionEnd = 0;

	public constructor(public id: string, public name: string) {}

	public rememberView(view: HTMLTextAreaElement) {
		this.scrollTop = view.scrollTop;
		this.scrollLeft = view.scrollLeft;
		this.selectionStart = view.selectionStart;
		this.selectionEnd = view.selectionEnd;
	}

	public async load(files: FilesApi, relative?: string) {
		const request = ++this.request;
		this.loading = true;
		try {
			const data = await files.read(this.id, relative);
			if (request === this.request) this.apply(data);
		} catch (error) {
			if (request === this.request)
				this.error = error instanceof Error ? error.message : "Could not read file.";
		} finally {
			if (request === this.request) this.loading = false;
		}
	}

	private apply(data: DocumentData) {
		this.id = data.id;
		this.name = data.name;
		this.text = data.text;
		this.path = data.path;
		this.relative = data.relative;
		this.error = "";
	}
}
