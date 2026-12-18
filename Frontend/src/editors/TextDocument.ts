import { FilesApi, type DocumentData } from "../api/filesApi";
import { MarkdownSource } from "./MarkdownSource";

export type EditorMode = "Text Editor" | "Markdown Editor" | "Markdown Preview";
export type Field = "title" | "body";
type Selection = { field: Field; start: number; end: number; backwards?: boolean };
type Snapshot = Selection & { source: MarkdownSource; raw: boolean; title: string | null; body: string };

export class TextDocument {
	private request = 0;
	private source = new MarkdownSource("", false);
	private markdown = false;
	public inserting = false;

	public get canInsertImage() {
		return this.loaded && this.markdown && this.editor !== "Markdown Preview" && !this.inserting;
	}
	private revision = "";
	private mode: EditorMode = "Markdown Editor";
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
	public selectionBackwards = false;
	public titleStart = 0;
	public titleEnd = 0;
	public location?: Selection;
	public field: Field = "body";

	public constructor(public id: string, public name: string) {}

	public static supports(name: string) {
		return /\.(md|txt)$/i.test(name);
	}

	public get isMarkdown() { return this.markdown; }
	public get editor() { return this.markdown ? this.mode : "Text Editor"; }
	public get raw() { return this.markdown && this.editor === "Text Editor"; }
	public get editorText() { return this.raw ? this.text.replace(/\r\n?/g, "\n") : this.body; }
	public get editorTitle() { return this.raw ? null : this.title; }

	public setEditor(mode: EditorMode) {
		if (this.mode === mode) return;
		const raw = this.raw;
		this.mode = mode;
		this.typing = undefined;
		if (raw !== this.raw) this.translateSelection();
	}

	private translateSelection() {
		const header = this.text.replace(/\r\n?/g, "\n").length - this.body.length;
		const offset = this.raw ? header : -header;
		this.select({ field: "body", start: Math.max(0, this.selectionStart + offset),
			end: Math.max(0, this.selectionEnd + offset), backwards: this.selectionBackwards });
	}

	public get text() {
		return this.source.compose(this.title, this.body);
	}

	public get dirty() {
		return this.text !== this.original;
	}

	public get canUndo() { return this.past.length > 0; }
	public get canRedo() { return this.future.length > 0; }


	public takeLocation() {
		const location = this.location;
		this.location = undefined;
		return location;
	}

	public select({ field, start, end, backwards = false }: Selection) {
		this.field = field;
		if (field === "title") {
			this.titleStart = start;
			this.titleEnd = end;
		} else {
			this.selectionStart = start;
			this.selectionEnd = end;
			this.selectionBackwards = backwards;
		}
	}

	private snapshot(field: Field): Snapshot {
		const start = field === "body" ? this.selectionStart : this.titleStart;
		const end = field === "body" ? this.selectionEnd : this.titleEnd;
		return { source: this.source, raw: this.raw, title: this.title, body: this.body, field, start, end,
			backwards: field === "body" && this.selectionBackwards };
	}

	public edit(field: Field, value: string, start: number, end: number, typing = false) {
		const previous = field === "title" ? this.editorTitle : this.editorText;
		if (!this.loaded || previous === null || previous === value) return;
		const before = this.snapshot(field);
		const time = Date.now();
		if (!typing || this.typing?.field !== field || this.typing.position !== before.start ||
			before.start !== before.end || time - this.typing.time > 900) {
			this.past.push(before);
			if (this.past.length > 200) this.past.shift();
		}
		this.typing = typing ? { field, position: end, time } : undefined;
		this.future.length = 0;
		if (this.raw) {
			this.source = this.source.reparse(value);
			this.title = this.source.title;
			this.body = this.source.body;
		} else this[field] = value;
		this.select({ field, start, end });
	}

	public undo() { this.restore(this.past, this.future); }
	public redo() { this.restore(this.future, this.past); }

	private restore(from: Snapshot[], to: Snapshot[]) {
		const state = from.pop();
		if (!state) return;
		this.typing = undefined;
		to.push(this.snapshot(this.raw ? "body" : state.field));
		this.source = state.source;
		this.title = state.title;
		this.body = state.body;
		this.select(state);
		if (this.raw !== state.raw) this.translateSelection();
	}

	public get content() {
		return { text: this.text, encoding: this.encoding, hasPreamble: this.hasPreamble };
	}

	public async save(files: FilesApi, revision = this.revision) {
		if (!this.loaded || this.saving) return false;
		const content = this.content;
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
		this.title = this.source.title;
		this.body = this.source.body;
		this.past.length = this.future.length = 0;
		this.typing = undefined;
	}
}
