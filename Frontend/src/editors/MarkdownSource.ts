import { isMap, isScalar, parseDocument } from "yaml";

export class MarkdownSource {
	public readonly title: string | null;
	public readonly body: string;
	private readonly newline: string;
	private readonly header: string;
	private readonly originalBody: string;
	private readonly start: number;
	private readonly end: number;

	public constructor(text: string, markdown: boolean) {
		this.newline = text.match(/\r\n?|\n/)?.[0] ?? "\n";
		const opening = markdown && /^---[ \t]*\r?\n/.exec(text);
		const offset = opening ? opening[0].length : 0;
		const closing = opening && /^---[ \t]*(?:\r?\n|$)/m.exec(text.slice(offset));
		let title: string | null = markdown ? "" : null;
		let header = "";
		let start = offset;
		let end = offset;
		if (opening) {
			title = null;
			if (closing) {
				const yaml = text.slice(offset, offset + closing.index);
				const parsed = parseDocument(yaml);
				const map = parsed.contents;
				if (!parsed.errors.length && !parsed.warnings.length && isMap(map) && !map.flow) {
					const value = map.get("title", true);
					if (!map.has("title")) title = "";
					else if (isScalar(value) && value.range && !value.anchor && !value.tag &&
						typeof value.value === "string" && !/[\r\n]/.test(value.value) &&
						!/[\r\n]/.test(yaml.slice(value.range[0], value.range[1]))) {
						title = value.value;
						start += value.range[0];
						end += value.range[1];
					}
				}
				if (title !== null) header = text.slice(0, offset + closing.index + closing[0].length);
			}
		}
		this.title = title;
		this.header = header;
		this.start = start;
		this.end = end;
		this.originalBody = text.slice(header.length);
		this.body = this.originalBody.replace(/\r\n?/g, "\n");
	}

	public reparse(value: string) {
		return new MarkdownSource(value.replaceAll("\n", this.newline), true);
	}

	public compose(title: string | null, body: string) {
		let header = this.header;
		const newline = this.newline;
		if (title !== this.title && title !== null && this.title !== null) {
			const value = JSON.stringify(title);
			if (!header) header = ["---", "title: " + value, "---", ""].join(newline);
			else {
				const replacement = this.start === this.end ? "title: " + value + newline : value;
				header = header.slice(0, this.start) + replacement + header.slice(this.end);
			}
		}
		if (header && body && !header.endsWith("\n")) header += newline;
		return header + (body === this.body ? this.originalBody : body.replaceAll("\n", newline));
	}
}
