import { FilesApi } from "../api/filesApi";
import type { FileChange } from "../api/folderNotifications";
import { type EditorMode, TextDocument } from "./TextDocument";

type Choice = "save" | "discard" | "cancel";
export type ClosePrompt = { deleting: boolean; names: string[]; answer: (choice: Choice) => void };

export class EditorManager {
	private defaultEditor: EditorMode = "Markdown Editor";
	private tabs: TextDocument[] = [];
	private history: TextDocument[] = [];
	private readonly listeners = new Set<() => void>();
	private version = 0;

	public constructor(private files: FilesApi) {
		try {
			const mode = localStorage.getItem("notes.markdownEditor");
			if (mode === "Text Editor" || mode === "Markdown Preview") this.defaultEditor = mode;
		} catch { /* Storage may be unavailable. */ }
	}

	public setDefaultEditor(mode: EditorMode) {
		this.defaultEditor = mode;
		try { localStorage.setItem("notes.markdownEditor", mode); } catch { /* Keep the session preference. */ }
		this.notify();
	}

	public get markdownEditor() { return this.defaultEditor; }

	private createDocument(id: string, name: string) {
		const tab = new TextDocument(id, name);
		tab.setEditor(this.defaultEditor);
		return tab;
	}

	public reconnect(files: FilesApi) {
		this.files = files;
		this.synchronise();
	}

	public get documents(): readonly TextDocument[] {
		return this.tabs;
	}

	public get active() {
		return this.history.at(-1);
	}

	public subscribe = (listener: () => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};

	public snapshot = () => this.version;

	private notify() {
		this.version++;
		for (const listener of this.listeners) listener();
	}

	public edited(document: TextDocument) {
		if (this.tabs.includes(document)) this.notify();
	}

	public get hasChanges() {
		return this.tabs.some(tab => tab.dirty);
	}

	public get saving() {
		return this.tabs.some(tab => tab.saving);
	}

	public async save(tab: TextDocument, revision?: string) {
		if (!this.tabs.includes(tab) || tab.saving) return false;
		const pending = tab.save(this.files, revision);
		this.notify();
		const success = await pending;
		if (!success) this.activate(tab);
		else this.notify();
		return success;
	}

	public async saveAll(documents: readonly TextDocument[] = this.tabs) {
		for (const tab of documents) {
			if (tab.dirty && !await this.save(tab)) return false;
		}
		return !documents.some(tab => tab.dirty);
	}

	public imageUrl(tab: TextDocument, relative: string) {
		return this.files.imageUrl(tab.id, relative);
	}

	public async insertImages(tab: TextDocument, images?: File[], position?: number) {
		if (!tab.canInsertImage || !this.tabs.includes(tab)) return;
		const { id, editorText: body, editor } = tab;
		const start = position ?? tab.selectionStart;
		const end = position ?? tab.selectionEnd;
		const links: string[] = [];
		tab.inserting = true;
		this.notify();
		try {
			for (const image of images ?? [undefined]) {
				const result = await this.files.insertImage(id, image);
				if (!result) continue;
				const name = decodeURIComponent(result.url.split("/").pop()!)
					.replace(/\.[^.]+$/, "").replace(/[[\]\\]/g, character => "\\" + character);
				links.push(`![${name}](${result.url})`);
			}
		} finally {
			tab.inserting = false;
			this.notify();
		}
		if (links.length && this.tabs.includes(tab)) {
			if (tab.editorText !== body || tab.editor !== editor || tab.id !== id)
				throw new Error("The note changed. The images were kept in its attachment folder.");
			const prefix = start && body[start - 1] !== "\n" ? "\n" : "";
			const suffix = body[end] === "\n" ? "" : "\n";
			const insertion = prefix + links.join("\n") + suffix;
			const cursor = start + insertion.length;
			tab.select({ field: "body", start, end });
			tab.edit("body", body.slice(0, start) + insertion + body.slice(end), cursor, cursor);
			this.notify();
		}
	}

	public async saveAs(tab: TextDocument) {
		if (tab.saving || !tab.loaded) return;
		tab.saving = true;
		tab.saveError = "";
		tab.copyFailed = false;
		this.notify();
		try {
			const data = await this.files.saveAs(tab.name, tab.content, this.tabs.map(item => item.path).filter(Boolean), tab.error ? undefined : tab.id);
			if (!data) return;
			let copy = this.tabs.find(item => item.id === data.id);
			if (!copy) {
				copy = this.createDocument(data.id, data.name);
				this.tabs.push(copy);
			}
			copy.apply(data);
			this.activate(copy);
		} catch (error) {
			tab.copyFailed = true;
			tab.saveError = error instanceof Error ? error.message : "Could not save a copy.";
			this.activate(tab);
		} finally {
			tab.saving = false;
			this.notify();
		}
	}

	public prompt?: ClosePrompt;

	public async prepareClose(documents: readonly TextDocument[] = this.tabs, deleting = false) {
		if (this.prompt || documents.some(tab => tab.saving)) return false;
		const dirty = documents.filter(tab => tab.dirty);
		if (!dirty.length) return true;
		const choice = await new Promise<Choice>(answer => {
			this.prompt = { deleting, names: dirty.map(tab => tab.relative || tab.path || tab.name), answer };
			this.notify();
		});
		this.prompt = undefined;
		this.notify();
		if (choice === "cancel") return false;
		if (choice === "discard") return true;
		return this.saveAll(documents);
	}

	public trackSession(folder: string) {
		const key = "notes.tabs:" + folder;
		if (!this.tabs.length) {
			try {
				const session = JSON.parse(localStorage.getItem(key) ?? "null");
				if (Array.isArray(session?.tabs)) {
					const seen = new Set<string>();
					for (const state of session.tabs) {
						const path = state?.relative;
						if (!path || typeof path !== "string" || seen.has(path)) continue;
						seen.add(path);
						const tab = this.createDocument("restore:" + path, path.split(/[\\/]/).pop()!);
						tab.relative = path;
						for (const field of ["selectionStart", "selectionEnd", "scrollTop", "scrollLeft"] as const)
							if (Number.isFinite(state[field])) tab[field] = state[field];
						this.tabs.push(tab);
						this.history.push(tab);
						void this.reload(tab);
					}
					const active = this.tabs.find(tab => tab.relative === session.active) ?? this.active;
					if (active) this.activate(active);
				}
			} catch {
				// Browser storage can be unavailable or contain an invalid session.
			}
		}

		const save = () => {
			const tabs = this.tabs.filter(tab => tab.relative).map(tab => ({
				relative: tab.relative, selectionStart: tab.selectionStart, selectionEnd: tab.selectionEnd,
				scrollTop: tab.scrollTop, scrollLeft: tab.scrollLeft,
			}));
			try {
				localStorage.setItem(key, JSON.stringify({ tabs, active: this.active?.relative }));
			} catch {
				// Reading files still works when browser storage is disabled.
			}
		};
		const beforeUnload = (event: BeforeUnloadEvent) => {
			if (!this.hasChanges && !this.saving) return;
			event.preventDefault();
			event.returnValue = true;
		};
		window.addEventListener("beforeunload", beforeUnload);
		let previous = "";
		const unsubscribe = this.subscribe(() => {
			const paths = JSON.stringify([this.active?.relative, ...this.tabs.map(tab => tab.relative)]);
			if (previous === paths) return;
			previous = paths;
			save();
		});
		window.addEventListener("pagehide", save);
		return () => {
			unsubscribe();
			window.removeEventListener("beforeunload", beforeUnload);
			window.removeEventListener("pagehide", save);
			save();
		};
	}

	public open(id: string, name: string, location?: TextDocument["location"]) {
		const existing = this.tabs.find(tab => tab.id === id);
		if (existing) {
			if (location && /\.md$/i.test(name)) existing.setEditor("Markdown Editor");
			existing.location = location;
			this.activate(existing);
			return;
		}
		const document = this.createDocument(id, name);
		if (location && /\.md$/i.test(name)) document.setEditor("Markdown Editor");
		document.location = location;
		this.tabs.push(document);
		this.activate(document);
		void this.reload(document);
	}

	public synchronise(changes?: FileChange[]) {
		for (const tab of this.tabs) {
			let affected = !changes;
			for (const { previous, relative } of changes ?? []) {
				const path = previous ?? relative;
				if (tab.relative === path || tab.relative.startsWith(path + "\\") || tab.relative.startsWith(path + "/")) {
					affected = true;
					if (previous) {
						tab.relative = relative + tab.relative.slice(previous.length);
						tab.name = tab.relative.split(/[\\/]/).pop()!;
						tab.path = "";
					}
				}
			}
			if (affected) void this.reload(tab);
		}
	}

	public async reload(document: TextDocument, discard = false) {
		if (discard && !window.confirm("Discard your edits and reload the file from disk?")) return;
		await document.load(this.files, document.relative || undefined, discard);
		const duplicate = this.tabs.find(tab => tab !== document && tab.id === document.id);
		if (duplicate && this.tabs.includes(document)) {
			const keep = duplicate.dirty ? duplicate : document;
			const other = keep === duplicate ? document : duplicate;
			if (!other.dirty) {
				if (this.active === other) this.activate(keep);
				this.close(other);
			}
		}
		if (this.tabs.includes(document)) this.notify();
	}

	public activate(document: TextDocument) {
		if (!this.tabs.includes(document)) return;
		this.history = this.history.filter(tab => tab !== document);
		this.history.push(document);
		this.notify();
	}

	public reveal(document: TextDocument) {
		return this.files.reveal(document.id);
	}

	public async recycle(id: string) {
		const files = this.files;
		const target = this.tabs.length ? await files.getPath(id) : undefined;
		const relative = target?.relative.replaceAll("\\", "/");
		const affected = this.tabs.filter(tab => {
			const path = tab.relative.replaceAll("\\", "/");
			return tab.id === id || (relative && (path === relative || path.startsWith(relative + "/")));
		});
		if (affected.some(tab => tab.saving || tab.inserting))
			throw new Error("Wait for the file operation to finish before deleting.");
		const drafts = affected.map(tab => ({ tab, text: tab.text }));
		if (!await this.prepareClose(affected, true)) return false;
		if (this.files !== files || drafts.some(({ tab, text }) => tab.text !== text || tab.saving || tab.inserting))
			throw new Error("The selection changed. Try deleting again.");
		if (!await files.recycle(id)) return false;
		this.remove(drafts.filter(({ tab, text }) => tab.text === text && !tab.saving && !tab.inserting)
			.map(({ tab }) => tab));
		return true;
	}

	public async close(...documents: TextDocument[]) {
		if (documents.some(tab => tab.saving)) return;
		if (documents.some(tab => tab.dirty) && !await this.prepareClose(documents)) return;
		this.remove(documents);
	}

	private remove(documents: TextDocument[]) {
		this.tabs = this.tabs.filter(tab => !documents.includes(tab));
		this.history = this.history.filter(tab => !documents.includes(tab));
		this.notify();
	}
}
