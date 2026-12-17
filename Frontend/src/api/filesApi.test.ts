import { afterEach, expect, it, vi } from "vitest";
import { FilesApi } from "./filesApi";

afterEach(() => {
	vi.unstubAllGlobals();
});

it("scopes mutations to the open root and sends a null destination for its top level", async () => {
	const request = vi.fn<typeof fetch>().mockImplementation(async () => Response.json("result"));
	vi.stubGlobal("fetch", request);
	const files = new FilesApi("current");
	await files.create("folder", "Note", false);
	await files.rename("note", "Draft.md");
	await files.move("note", null);
	await files.reveal("note");
	await files.recycle("note");
	expect(request.mock.calls.map(([url, options]) => [url, options?.body])).toEqual([
		["/api/files/current/create", JSON.stringify({ parentId: "folder", name: "Note", isFolder: false })],
		["/api/files/current/note/rename", JSON.stringify("Draft.md")],
		["/api/files/current/note/move", JSON.stringify({ parentId: null })],
		["/api/files/current/note/reveal", undefined],
		["/api/files/current/note/recycle", undefined],
	]);
});
