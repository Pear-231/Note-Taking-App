import { FilesApi } from "../api/filesApi";
import { TextDocument } from "./TextDocument";

export class EditorManager {
	private tabs: TextDocument[] = [];
	private history: TextDocument[] = [];
	private readonly listeners = new Set<() => void>();
	private version = 0;

	public constructor(private readonly files: FilesApi) {}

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

	public open(id: string, name: string) {
		const existing = this.tabs.find(tab => tab.id === id);
		if (existing) {
			this.activate(existing);
			return;
		}
		const document = new TextDocument(id, name);
		this.tabs.push(document);
		this.activate(document);
		void this.reload(document);
	}

	public async reload(document: TextDocument) {
		await document.load(this.files);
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

	public close(...documents: TextDocument[]) {
		this.tabs = this.tabs.filter(tab => !documents.includes(tab));
		this.history = this.history.filter(tab => !documents.includes(tab));
		this.notify();
	}
}
