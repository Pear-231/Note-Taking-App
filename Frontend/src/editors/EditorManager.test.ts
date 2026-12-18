import { expect, it, vi } from "vitest";
import { FilesApi } from "../api/filesApi";
import { EditorManager } from "./EditorManager";

it("identifies tabs by file and returns to the most recently active tab", () => {
	const files = new FilesApi("root");
	const read = vi.spyOn(files, "read").mockRejectedValue(new Error("Offline"));
	const manager = new EditorManager(files);
	manager.open("a", "Rome.md");
	manager.open("b", "Rome.md");
	manager.open("c", "Draft.md");
	manager.open("a", "Rome.md");
	expect(manager.documents.map(tab => tab.id)).toEqual(["a", "b", "c"]);
	expect(read).toHaveBeenCalledTimes(3);
	manager.close(manager.documents[1]);
	expect(manager.active?.id).toBe("a");
	manager.close(manager.documents[0]);
	expect(manager.active?.id).toBe("c");
	manager.close(manager.documents[0]);
	expect(manager.active).toBeUndefined();
});

it("tracks a renamed parent and retains text while the file is missing", async () => {
	const files = new FilesApi("root");
	const file = { id: "a", name: "A.md", relative: "Old/A.md", path: "Notes/Old/A.md", text: "Original" };
	const read = vi.spyOn(files, "read").mockResolvedValueOnce(file).mockRejectedValueOnce(new Error("Missing"));
	const manager = new EditorManager(files);
	manager.open("a", file.name);
	await vi.waitFor(() => expect(manager.active?.text).toBe("Original"));
	manager.synchronise([{ previous: "Old", relative: "New" }]);
	await vi.waitFor(() => expect(manager.active?.error).toBe("Missing"));
	expect(manager.active?.text).toBe("Original");
	expect(read).toHaveBeenLastCalledWith("a", "New/A.md");
	read.mockResolvedValue({ ...file, id: "b", relative: "New/A.md", text: "Restored" });
	manager.synchronise([{ relative: "New/A.md" }]);
	await vi.waitFor(() => expect(manager.active?.text).toBe("Restored"));
	expect(manager.active?.error).toBe("");
});

it("cancels a group close before losing any tabs and only prompts for changed files", async () => {
	const files = new FilesApi("root");
	vi.spyOn(files, "read").mockImplementation(async id => ({
		id, name: id, relative: id, path: id, text: "Original",
	}));
	const manager = new EditorManager(files);
	manager.open("A.md", "A.md");
	manager.open("B.md", "B.md");
	await vi.waitFor(() => expect(manager.active?.loaded).toBe(true));
	manager.documents[0].edit("body", "Draft", 5, 5);
	const cancelled = manager.close(...manager.documents);
	expect(manager.prompt?.names).toEqual(["A.md"]);
	manager.prompt!.answer("cancel");
	await cancelled;
	expect(manager.documents).toHaveLength(2);
	expect(manager.hasChanges).toBe(true);
	const discard = manager.close(...manager.documents);
	manager.prompt!.answer("discard");
	await discard;
	expect(manager.hasChanges).toBe(false);
});

it("opens Save As outside the folder and keeps both documents independently saveable", async () => {
	const files = new FilesApi("root");
	const original = { id: "a", name: "A.md", relative: "A.md", path: "Notes/A.md", text: "Before", revision: "1" };
	vi.spyOn(files, "read").mockResolvedValue(original);
	vi.spyOn(files, "saveAs").mockResolvedValueOnce(null).mockResolvedValueOnce({
		...original, id: "b", name: "B.md", path: "Outside/B.md", relative: "", text: "Draft", revision: "2",
	});
	const save = vi.spyOn(files, "save").mockResolvedValue({ revision: "3", conflict: false });
	const manager = new EditorManager(files);
	manager.open("a", original.name);
	await vi.waitFor(() => expect(manager.active?.loaded).toBe(true));
	const tab = manager.active!;
	tab.edit("body", "Draft", 5, 5);
	await manager.saveAs(tab);
	expect(manager.documents).toHaveLength(1);
	await manager.saveAs(tab);
	expect(manager.active?.id).toBe("b");
	expect(tab.dirty).toBe(true);
	expect(manager.active?.dirty).toBe(false);
	manager.active!.edit("body", "More", 4, 4);
	expect(await manager.saveAll()).toBe(true);
	expect(save.mock.calls.map(([id, content]) => [id, content.text])).toEqual([["a", "Draft"], ["b", "More"]]);
});

it("keeps every tab open after a partial Save All on close and retries only unsaved documents", async () => {
	const files = new FilesApi("root");
	vi.spyOn(files, "read").mockImplementation(async id => ({
		id, name: id, relative: id, path: id, text: "Initial", revision: "before",
	}));
	const save = vi.spyOn(files, "save").mockResolvedValueOnce({ revision: "after", conflict: false })
		.mockRejectedValueOnce(new Error("Disk full")).mockResolvedValue({ revision: "retry", conflict: false });
	const manager = new EditorManager(files);
	manager.open("A.md", "A.md");
	manager.open("B.md", "B.md");
	await vi.waitFor(() => expect(manager.documents.every(tab => tab.loaded)).toBe(true));
	for (const tab of manager.documents) tab.edit("body", "Modified", 8, 8);
	const close = manager.close(...manager.documents);
	manager.prompt!.answer("save");
	await close;
	expect(manager.documents.map(tab => tab.dirty)).toEqual([false, true]);
	expect(manager.active?.saveError).toBe("Disk full");
	expect(manager.active?.text).toBe("Modified");
	const retry = manager.close(...manager.documents);
	expect(manager.prompt?.names).toEqual(["B.md"]);
	manager.prompt!.answer("save");
	await retry;
	expect(manager.documents).toHaveLength(0);
	expect(save.mock.calls.map(([id]) => id)).toEqual(["A.md", "B.md", "B.md"]);
});

it("keeps a picked image in its original tab and undoes the whole reference", async () => {
	const files = new FilesApi("root");
	vi.spyOn(files, "read").mockImplementation(async id => ({
		id, name: id + ".md", relative: id + ".md", path: "Notes/" + id + ".md", text: "Before",
	}));
	vi.spyOn(files, "insertImage").mockResolvedValueOnce(null)
		.mockResolvedValueOnce({ url: "A.assets/Photo%20%5B1%5D.jpeg" });
	const manager = new EditorManager(files);
	manager.open("A", "A.md");
	await vi.waitFor(() => expect(manager.active?.loaded).toBe(true));
	const note = manager.active!;
	await manager.insertImages(note);
	expect(note.dirty).toBe(false);
	const insert = manager.insertImages(note);
	manager.open("B", "B.md");
	await insert;
	expect(manager.active?.name).toBe("B.md");
	expect(note.body).toBe("![Photo \\[1\\]](A.assets/Photo%20%5B1%5D.jpeg)\nBefore");
	note.undo();
	expect(note.body).toBe("Before");
	note.redo();
	expect(note.body).toContain("A.assets/");
});

it("saves only the affected folder's drafts before recycling and keeps siblings open", async () => {
	const files = new FilesApi("root");
	vi.spyOn(files, "read").mockImplementation(async id => ({
		id, name: "A.md", path: id, relative: id + "\\A.md", text: "Initial",
	}));
	vi.spyOn(files, "getPath").mockResolvedValue({ path: "Notes/Trip", relative: "Trip" });
	const save = vi.spyOn(files, "save").mockResolvedValue({ revision: "2", conflict: false });
	const recycle = vi.spyOn(files, "recycle").mockResolvedValue(true);
	const manager = new EditorManager(files);
	manager.open("Trip", "A.md");
	manager.open("Trips", "A.md");
	await vi.waitFor(() => expect(manager.documents.every(tab => tab.loaded)).toBe(true));
	for (const tab of manager.documents) tab.edit("body", "Draft", 5, 5);
	const pending = manager.recycle("folder");
	await vi.waitFor(() => expect(manager.prompt?.names).toEqual(["Trip\\A.md"]));
	manager.prompt!.answer("save");
	expect(await pending).toBe(true);
	expect(save).toHaveBeenCalledTimes(1);
	expect(save.mock.invocationCallOrder[0]).toBeLessThan(recycle.mock.invocationCallOrder[0]);
	expect(manager.documents.map(tab => tab.id)).toEqual(["Trips"]);
	expect(manager.active?.dirty).toBe(true);
});

it("keeps drafts after cancellation, failed saves and failed recycling", async () => {
	const files = new FilesApi("root");
	vi.spyOn(files, "read").mockResolvedValue({ id: "a", name: "A.md", path: "A.md", relative: "A.md", text: "Initial" });
	vi.spyOn(files, "getPath").mockResolvedValue({ path: "A.md", relative: "A.md" });
	vi.spyOn(files, "save").mockRejectedValue(new Error("Full"));
	const recycle = vi.spyOn(files, "recycle").mockRejectedValueOnce(new Error("Unavailable")).mockResolvedValue(true);
	const manager = new EditorManager(files);
	manager.open("a", "A.md");
	await vi.waitFor(() => expect(manager.active?.loaded).toBe(true));
	manager.active!.edit("body", "Draft", 5, 5);
	for (const choice of ["cancel", "save", "discard", "discard"] as const) {
		const pending = manager.recycle("a");
		await vi.waitFor(() => expect(manager.prompt?.deleting).toBe(true));
		expect(manager.active?.text).toBe("Draft");
		manager.prompt!.answer(choice);
		if (choice !== "discard") {
			expect(await pending).toBe(false);
			expect(recycle).not.toHaveBeenCalled();
		} else if (!recycle.mock.calls.length) await expect(pending).rejects.toThrow("Unavailable");
		else expect(await pending).toBe(true);
	}
	expect(manager.documents).toHaveLength(0);
});

it("retains edits made while Windows is recycling a file", async () => {
	const files = new FilesApi("root");
	vi.spyOn(files, "read").mockResolvedValue({ id: "a", name: "A.md", path: "A.md", relative: "A.md", text: "Initial" });
	vi.spyOn(files, "getPath").mockResolvedValue({ path: "A.md", relative: "A.md" });
	let finish!: (result: boolean) => void;
	const recycle = vi.spyOn(files, "recycle").mockReturnValue(new Promise(resolve => { finish = resolve; }));
	const manager = new EditorManager(files);
	manager.open("a", "A.md");
	await vi.waitFor(() => expect(manager.active?.loaded).toBe(true));
	const pending = manager.recycle("a");
	await vi.waitFor(() => expect(recycle).toHaveBeenCalled());
	manager.active!.edit("body", "Late edit", 9, 9);
	finish(true);
	await pending;
	expect(manager.active?.text).toBe("Late edit");
	expect(manager.active?.dirty).toBe(true);
});
