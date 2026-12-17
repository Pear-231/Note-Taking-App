import { afterEach, expect, it, vi } from "vitest";
import { FilesApi } from "../api/filesApi";
import { TextDocument } from "./TextDocument";

afterEach(() => {
	vi.unstubAllGlobals();
});

it("ignores late responses and retains the last successful text on failure", async () => {
	const api = new FilesApi("root");
	const note = new TextDocument("one", "Note.md");
	let complete!: (response: Response) => void;
	const pending = new Promise<Response>(resolve => { complete = resolve; });
	const request = vi.fn<typeof fetch>()
		.mockReturnValueOnce(pending)
		.mockResolvedValueOnce(Response.json({ id: "two", name: "New.md", text: "Current" }))
		.mockResolvedValueOnce(Response.json({ message: "Missing" }, { status: 400 }));
	vi.stubGlobal("fetch", request);
	const first = note.load(api);
	await note.load(api, "New.md");
	complete(Response.json({ text: "Old" }));
	await first;
	expect(note.id).toBe("two");
	await note.load(api);
	expect(note.text).toBe("Current");
	expect(note.error).toBe("Missing");
});

it("tracks title and body edits independently per tab, grouping consecutive typing", async () => {
	const api = new FilesApi("root");
	vi.spyOn(api, "read").mockImplementation(async id => ({
		id, name: id + ".md", path: id, relative: id, text: "A\r\nB",
	}));
	const first = new TextDocument("1", "1.md");
	const second = new TextDocument("2", "2.md");
	await Promise.all([first.load(api), second.load(api)]);
	first.edit("title", "R", 1, 1, true);
	first.edit("title", "Rome", 4, 4, true);
	first.edit("body", "C", 1, 1);
	second.edit("body", "Other", 5, 5);
	first.undo();
	expect(first.title).toBe("Rome");
	expect(first.body).toBe("A\nB");
	expect(second.body).toBe("Other");
	first.undo();
	expect(first.text).toBe("A\r\nB");
	expect(first.dirty).toBe(false);
	first.redo();
	expect(first.title).toBe("Rome");
	first.edit("title", "Paris", 5, 5);
	expect(first.canRedo).toBe(false);
});

it("keeps typing that happens during a reload and updates file identity", async () => {
	const api = new FilesApi("root");
	const doc = new TextDocument("1", "A.md");
	const file = { id: "1", name: "A.md", relative: "A.md", path: "Notes/A.md", text: "original" };
	vi.spyOn(api, "read").mockResolvedValueOnce(file).mockResolvedValueOnce({
		...file, id: "2", name: "B.md", text: "external",
	});
	await doc.load(api);
	const reload = doc.load(api);
	doc.edit("body", "draft", 5, 5);
	await reload;
	expect(doc.id).toBe("2");
	expect(doc.name).toBe("B.md");
	expect(doc.text).toBe("draft");
	expect(doc.externalChange).toBe(true);
	doc.undo();
	expect(doc.text).toBe("original");
});
