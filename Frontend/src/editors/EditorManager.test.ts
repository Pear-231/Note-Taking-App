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
