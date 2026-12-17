import { expect, it } from "vitest";
import { defaults, SearchQuery } from "./SearchQuery";

it("matches literal punctuation and keeps locations in editor coordinates", () => {
	const query = new SearchQuery({ ...defaults, text: "[A]." });
	expect(query.inDocument({ title: "[a].", body: "😀 [A]." })).toEqual([
		{ field: "title", start: 0, end: 4 }, { field: "body", start: 3, end: 7 },
	]);
});

it("recognises whole words beside accented letters and respects case", () => {
	const query = new SearchQuery({ text: "Rome", wholeWord: true, matchCase: true });
	expect(query.matches("Rome, Romeé rome Roman Rome2")).toHaveLength(1);
});
