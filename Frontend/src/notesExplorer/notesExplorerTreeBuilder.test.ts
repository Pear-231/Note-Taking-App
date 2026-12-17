import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TreeNodeType } from "./models/notesExplorerTreeNode";
import { NotesExplorerTreeBuilder } from "./notesExplorerTreeBuilder";

describe("NotesExplorerTreeBuilder", () => {
	const root = NotesExplorerTreeBuilder.rootNodeId;
	const childrenUrl = "/api/tree/nodes/children";
	const folder = { id: "history", name: "History", treeNodeType: TreeNodeType.Folder, hasChildren: true };
	const note = { id: "rome", name: "Rome", treeNodeType: TreeNodeType.Note, hasChildren: false };
	let builder: NotesExplorerTreeBuilder;
	let request: ReturnType<typeof vi.fn<typeof fetch>>;

	beforeEach(() => {
		builder = new NotesExplorerTreeBuilder();
		request = vi.fn<typeof fetch>();
		vi.stubGlobal("fetch", request);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("shares the pending root request and caches both children and node details", async () => {
		request.mockResolvedValueOnce(Response.json([note]));

		const first = builder.getChildren(root);
		expect(builder.getChildren(root)).toBe(first);
		expect(await first).toEqual([note.id]);
		expect(await builder.getChildren(root)).toEqual([note.id]);
		expect(await builder.getNode(note.id)).toMatchObject(note);
		expect(request).toHaveBeenCalledExactlyOnceWith(childrenUrl);
	});

	it("prefetches only the first ten non-empty folders and reuses their results", async () => {
		const folders = Array.from({ length: 11 }, (_, index) => ({ ...folder, id: String(index) }));
		const empty = { ...folder, id: "empty", hasChildren: false };
		request.mockResolvedValueOnce(Response.json([empty, note, ...folders]));
		request.mockImplementation(async () => Response.json([]));

		await builder.getChildren(root);
		expect(await builder.getChildren("0")).toEqual([]);
		expect(request.mock.calls.slice(1)).toEqual(folders.slice(0, 10).map((item) => [`${childrenUrl}?parentId=${item.id}`]));
	});

	it("allows a failed root request to be retried", async () => {
		request.mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(Response.json([note]));

		await expect(builder.getChildren(root)).rejects.toThrow("503");
		expect(await builder.getChildren(root)).toEqual([note.id]);
	});

	it("shares an outstanding prefetch and allows another attempt after it fails", async () => {
		let rejectPrefetch: (error: Error) => void;
		const prefetch = new Promise<Response>((_, reject) => {
			rejectPrefetch = reject;
		});
		request
			.mockResolvedValueOnce(Response.json([folder]))
			.mockReturnValueOnce(prefetch)
			.mockResolvedValueOnce(Response.json([note]));

		expect(await builder.getChildren(root)).toEqual([folder.id]);
		expect(request).toHaveBeenCalledTimes(2);
		const pending = builder.getChildren(folder.id);
		rejectPrefetch!(new Error("Offline"));
		await expect(pending).rejects.toThrow("Offline");
		expect(await builder.getChildren(folder.id)).toEqual([note.id]);
		expect(request).toHaveBeenLastCalledWith(`${childrenUrl}?parentId=${folder.id}`);
	});
});
