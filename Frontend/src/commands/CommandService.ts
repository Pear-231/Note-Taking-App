import type { Command } from "./Command";

export class CommandService {
	private readonly commands = new Map<string, Command>();
	private editor: Command[] = [];
	private readonly listeners = new Set<() => void>();
	private readonly targets = new Map<Command, string>();
	private revision = 0;

	public subscribe = (listener: () => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};

	public snapshot = () => this.revision;

	public register(commands: Command[], targetSelector?: string) {
		for (const command of commands) {
			this.commands.set(command.label, command);
			if (targetSelector) this.targets.set(command, targetSelector);
		}
		this.notify();
		return () => {
			for (const command of commands) {
				this.targets.delete(command);
				if (this.commands.get(command.label) === command) this.commands.delete(command.label);
			}
			this.notify();
		};
	}

	public registerEditor(commands: Command[]) {
		this.editor = commands;
		this.notify();
		return () => {
			if (this.editor === commands) this.editor = [];
			this.notify();
		};
	}

	public get(label: string) {
		return this.editor.find(command => command.label === label) ?? this.commands.get(label);
	}

	public run(label: string) {
		this.get(label)?.run();
	}

	public handleShortcut(event: KeyboardEvent) {
		if (event.defaultPrevented || event.isComposing || event.repeat) return;
		const target = event.target;
		const find = (event.ctrlKey || event.metaKey) && (event.key.toLowerCase() === "f" || event.key === ";");
		if (!find && target instanceof HTMLElement && !target.closest("[data-source]")) {
			if (target.closest("input, [contenteditable], [role=menu]")) return;
			if (target instanceof HTMLTextAreaElement && !target.readOnly) return;
		}
		const shortcut = [
			event.ctrlKey || event.metaKey ? "Ctrl" : "",
			event.altKey ? "Alt" : "",
			event.shiftKey ? "Shift" : "",
			event.key.length === 1 ? event.key.toUpperCase() : event.key,
		].filter(Boolean).join("+");

		if (target instanceof HTMLElement && target.closest("[role=tablist]")) {
			const action = this.editor.find(command => command.shortcut === shortcut ||
				(shortcut === "Ctrl+Shift+Z" && command.label === "Redo"));
			if (action && !action.disabled) {
				event.preventDefault();
				action.run();
				return;
			}
		}

		for (const command of this.commands.values()) {
			if (command !== this.get(command.label) || command.shortcut !== shortcut) continue;
			if (command.disabled) {
				if (shortcut === "Ctrl+S" || shortcut === "Ctrl+Shift+S") event.preventDefault();
				continue;
			}
			const selector = this.targets.get(command);
			if (selector && !(target instanceof HTMLElement && target.closest(selector))) return;
			if (target instanceof HTMLTextAreaElement && shortcut === "Ctrl+C") return;
			event.preventDefault();
			command.run();
			return;
		}
	}

	private notify() {
		this.revision++;
		for (const listener of this.listeners) listener();
	}
}
