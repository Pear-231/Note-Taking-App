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
