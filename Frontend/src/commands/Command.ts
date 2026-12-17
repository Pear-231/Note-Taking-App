export class Command {
	public constructor(
		public readonly label: string,
		private readonly execute: () => void,
		public readonly disabled = false,
		public readonly shortcut?: string,
		public readonly heading?: string,
	) {}

	public run = () => {
		if (!this.disabled) this.execute();
	};
}
