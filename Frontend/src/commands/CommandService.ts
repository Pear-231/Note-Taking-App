import type { Command } from "./Command";

export class CommandService {
	private readonly commands = new Map<string, Command>();
	private readonly listeners = new Set<() => void>();
	private revision = 0;

	public subscribe = (listener: () => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};

	public snapshot = () => this.revision;

	public register(commands: Command[]) {
		for (const command of commands) this.commands.set(command.label, command);
		this.notify();
		return () => {
			for (const command of commands)
				if (this.get(command.label) === command) this.commands.delete(command.label);
			this.notify();
		};
	}

	public get(label: string) {
		return this.commands.get(label);
	}

	public run(label: string) {
		this.get(label)?.run();
	}

	private notify() {
		this.revision++;
		for (const listener of this.listeners) listener();
	}
}
