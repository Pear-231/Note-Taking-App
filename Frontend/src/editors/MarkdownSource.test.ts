import { expect, it } from "vitest";
import { MarkdownSource } from "./MarkdownSource";

it("updates just the YAML scalar and preserves comments, unknown fields and line endings", () => {
	const text = "---\r\ntags: [rome]\r\ntitle: Original # keep\r\n---\r\n\r\nText\r\n";
	const source = new MarkdownSource(text, true);
	expect(source.title).toBe("Original");
	expect(source.body).toBe("\nText\n");
	expect(source.compose("New: #1", source.body)).toBe(text.replace("Original", '"New: #1"'));
	expect(source.compose(source.title, "A\nB")).toBe(text.split("\r\n\r\n")[0] + "\r\nA\r\nB");
});

it("adds a title only on request", () => {
	for (const text of ["body", "---\nauthor: Me\n---\nbody"]) {
		const source = new MarkdownSource(text, true);
		expect(source.compose("", "body")).toBe(text);
		const edited = new MarkdownSource(source.compose("Rome", "body"), true);
		expect(edited.title).toBe("Rome");
		expect(edited.body).toBe("body");
	}
});

it("keeps unsupported headers and plain text fully editable as source", () => {
	for (const text of ["---\ntitle: [one]\n---\ntext", "---\ntitle: [oops\n---\ntext", "---\ntext"]) {
		const source = new MarkdownSource(text, true);
		expect(source.title).toBeNull();
		expect(source.body).toBe(text);
	}
	expect(new MarkdownSource("hello", false).title).toBeNull();
});
