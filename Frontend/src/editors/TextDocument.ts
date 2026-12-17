import { FilesApi, type DocumentData } from "../api/filesApi";
import { MarkdownSource } from "./MarkdownSource";

export type Field = "title" | "body";
type Selection = { field: Field; start: number; end: number };
type Snapshot = Selection & { title: string | null; body: string };

export class TextDocument {
	private request = 0;
	private source = new MarkdownSource("", false);
	private markdown = false;
	public inserting = false;

	public get canInsertImage() {
		return this.loaded && this.markdown && !this.inserting;
	}
	private revision = "";
	private savedTitle: string | null = null;
	private savedBody = "";
	public saving = false;
	public saveError = "";
	public copyFailed = false;
	public conflictRevision?: string;
	private original = "";
	private readonly past: Snapshot[] = [];
	private readonly future: Snapshot[] = [];
	private typing?: { field: Field; position: number; time: number };
	public title: string | null = null;
	public body = "";
	public encoding = "utf-8";
	public hasPreamble = false;
	public loaded = false;
	public externalChange = false;
	public path = "";
	public relative = "";
	public error = "";
	public loading = false;
	public scrollTop = 0;
	public scrollLeft = 0;
	public selectionStart = 0;
	public selectionEnd = 0;
	public titleStart = 0;
	public titleEnd = 0;
	public field: Field = "body";

	public constructor(public id: string, public name: string) {}

	public static supports(name: string) {
		return /\.(md|txt)$/i.test(name);
	}

	public get text() {
		return this.source.compose(this.title, this.body);
	}

	public get dirty() {
		return this.title !== this.savedTitle || this.body !== this.savedBody;
	}

	public get canUndo() { return this.past.length > 0; }
	public get canRedo() { return this.future.length > 0; }

	public rememberView(view: HTMLTextAreaElement) {
		this.scrollTop = view.scrollTop;
		this.scrollLeft = view.scrollLeft;
		this.selectionStart = view.selectionStart;
		this.selectionEnd = view.selectionEnd;
	}

	public select({ field, start, end }: Selection) {
		this.field = field;
		if (field === "title") {
			this.titleStart = start;
			this.titleEnd = end;
		} else {
			this.selectionStart = start;
			this.selectionEnd = end;
		}
	}

	private snapshot(field: Field): Snapshot {
		const start = field === "body" ? this.selectionStart : this.titleStart;
		const end = field === "body" ? this.selectionEnd : this.titleEnd;
		return { title: this.title, body: this.body, field, start, end };
	}

	public edit(field: Field, value: string, start: number, end: number, typing = false) {
		if (!this.loaded || this[field] === null || this[field] === value) return;
		const before = this.snapshot(field);
		const time = Date.now();
		if (!typing || this.typing?.field !== field || this.typing.position !== before.start ||
			before.start !== before.end || time - this.typing.time > 900) {
			this.past.push(before);
			if (this.past.length > 200) this.past.shift();
		}
		this.typing = typing ? { field, position: end, time } : undefined;
		this.future.length = 0;
		this[field] = value;
		this.select({ field, start, end });
	}

	public undo() { this.restore(this.past, this.future); }
	public redo() { this.restore(this.future, this.past); }

	private restore(from: Snapshot[], to: Snapshot[]) {
		const state = from.pop();
		if (!state) return;
		this.typing = undefined;
		to.push(this.snapshot(state.field));
		this.title = state.title;
		this.body = state.body;
		this.select(state);
	}

	public get content() {
		return { text: this.text, encoding: this.encoding, hasPreamble: this.hasPreamble };
	}

	public async save(files: FilesApi, revision = this.revision) {
		if (!this.loaded || this.saving) return false;
		const content = this.content;
		const { title, body } = this;
		this.saving = true;
		this.typing = undefined;
		this.saveError = "";
		this.copyFailed = false;
		this.request++;
		this.loading = false;
		try {
			const result = await files.save(this.id, content, revision);
			if (result.conflict) {
				this.conflictRevision = result.revision;
				this.externalChange = true;
				return false;
			}
			this.conflictRevision = undefined;
			this.externalChange = false;
			this.error = "";
			this.revision = result.revision;
			this.original = content.text;
			this.savedTitle = title;
			this.savedBody = body;
			return true;
		} catch (error) {
			this.saveError = error instanceof Error ? error.message : "Could not save this file.";
			return false;
		} finally {
			this.saving = false;
		}
	}

	public async load(files: FilesApi, relative?: string, discard = false) {
		const previous = discard ? this.text : undefined;
		const request = ++this.request;
		this.loading = true;
		try {
			const data = await files.read(this.id, relative);
			if (request === this.request) this.apply(data, discard && this.text === previous);
		} catch (error) {
			if (request === this.request)
				this.error = error instanceof Error ? error.message : "Could not read file.";
		} finally {
			if (request === this.request) this.loading = false;
		}
	}

	public apply(data: DocumentData, discard = false) {
		const markdown = data.name.toLowerCase().endsWith(".md");
		const changed = !this.loaded || this.original !== data.text ||
			markdown !== this.markdown;
		this.id = data.id;
		this.name = data.name;
		this.path = data.path;
		this.relative = data.relative;
		this.error = "";
		if (this.saving) return;
		this.externalChange = !discard && (changed || this.revision !== (data.revision ?? "")) && this.dirty;
		if (this.dirty && !discard) return;
		this.saveError = "";
		this.revision = data.revision ?? "";
		this.conflictRevision = undefined;
		this.encoding = data.encoding ?? "utf-8";
		this.hasPreamble = data.hasPreamble ?? false;
		if (!changed && !discard) return;
		this.loaded = true;
		this.markdown = markdown;
		this.original = data.text;
		this.source = new MarkdownSource(data.text, markdown);
		this.savedTitle = this.title = this.source.title;
		this.savedBody = this.body = this.source.body;
		this.past.length = this.future.length = 0;
		this.typing = undefined;
	}
}
