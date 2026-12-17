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
