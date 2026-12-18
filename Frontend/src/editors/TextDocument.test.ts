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

it("acknowledges only the submitted draft, retains undo and checks the latest revision", async () => {
	const files = new FilesApi("root");
	const doc = new TextDocument("id", "Draft.md");
	doc.apply({ id: "id", name: "Draft.md", text: "A", path: "Draft.md", relative: "Draft.md", revision: "1" });
	const save = vi.spyOn(files, "save").mockResolvedValueOnce({ revision: "2", conflict: false })
		.mockResolvedValueOnce({ revision: "3", conflict: true }).mockRejectedValueOnce(new Error("Offline"));
	doc.edit("body", "AB", 2, 2, true);
	const pending = doc.save(files);
	doc.edit("body", "ABC", 3, 3, true);
	expect(await pending).toBe(true);
	expect(doc.dirty).toBe(true);
	doc.undo();
	expect(doc.body).toBe("AB");
	expect(doc.dirty).toBe(false);
	doc.redo();
	expect(await doc.save(files)).toBe(false);
	expect(save).toHaveBeenLastCalledWith("id", expect.objectContaining({ text: "ABC" }), "2");
	expect(doc.conflictRevision).toBe("3");
	expect(await doc.save(files, doc.conflictRevision)).toBe(false);
	expect(doc.saveError).toBe("Offline");
	expect(doc.dirty).toBe(true);
	expect(doc.body).toBe("ABC");
});

it("preserves newer edits and failed reads when explicitly reloading a conflict", async () => {
	const files = new FilesApi("root");
	const doc = new TextDocument("id", "A.md");
	const original = { id: "id", name: "A.md", text: "A", path: "A.md", relative: "A.md", revision: "1" };
	const external = { ...original, text: "External", revision: "2" };
	doc.apply(original);
	doc.edit("body", "Draft", 5, 5);
	vi.spyOn(files, "read").mockRejectedValueOnce(new Error("Missing")).mockResolvedValue(external);
	await doc.load(files, "A.md", true);
	expect(doc.body).toBe("Draft");
	const pending = doc.load(files, "A.md", true);
	doc.edit("body", "Newer", 5, 5);
	await pending;
	expect(doc.body).toBe("Newer");
	expect(doc.externalChange).toBe(true);
	await doc.load(files, "A.md", true);
	expect(doc.body).toBe("External");
	expect(doc.dirty).toBe(false);
	expect(doc.canUndo).toBe(false);
});

it("shares history between raw and formatted edits without rewriting other metadata", () => {
	const note = new TextDocument("one", "Note.md");
	const text = "---\r\ntitle: Rome\r\nother: keep\r\n---\r\nLine\r\n";
	note.apply({ id: "one", name: "Note.md", relative: "Note.md", path: "Notes/Note.md", text });
	note.setEditor("Text Editor");
	expect(note.dirty).toBe(false);
	note.edit("body", note.editorText.replace("Rome", "Paris"), 14, 14);
	note.setEditor("Markdown Editor");
	expect(note.title).toBe("Paris");
	note.edit("body", "Draft", 5, 5);
	note.undo();
	expect(note.text).toBe(text.replace("Rome", "Paris"));
	note.undo();
	expect(note.text).toBe(text);
	expect(note.dirty).toBe(false);
	note.redo();
	expect(note.title).toBe("Paris");
	expect(note.dirty).toBe(true);
});
