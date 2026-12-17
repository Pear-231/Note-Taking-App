import type { Field } from "../editors/TextDocument";

export type Options = { text: string; matchCase: boolean; wholeWord: boolean };
export const defaults: Options = { text: "", matchCase: false, wholeWord: false };
export type Match = { field: Field; start: number; end: number };

export class SearchQuery {
	private readonly pattern?: RegExp;

	constructor({ text, matchCase, wholeWord }: Options) {
		if (!text) return;
		const literal = text.replace(/[.*+?^${}()|[\]\\]/g, character => "\\" + character);
		const word = "[\\p{L}\\p{M}\\p{N}_]";
		this.pattern = new RegExp(wholeWord ? `(?<!${word})${literal}(?!${word})` : literal, matchCase ? "gu" : "giu");
	}

	public matches(text: string, field: Field = "body"): Match[] {
		if (!this.pattern) return [];
		return Array.from(text.matchAll(this.pattern), match => ({
			field, start: match.index, end: match.index + match[0].length,
		}));
	}

	public inDocument(source: { title: string | null; body: string }) {
		return [...this.matches(source.title ?? "", "title"), ...this.matches(source.body)];
	}
}
