import { afterEach, expect, it, vi } from "vitest";
import { FileSystemApi } from "./fileSystemApi";

afterEach(() => {
	vi.unstubAllGlobals();
});

it("sends only the new folder name for the host to create under the selected parent", async () => {
	const folder = { id: "1", path: "C:\\Notes", revision: 0 };
	const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json(folder));
	vi.stubGlobal("fetch", request);

	expect(await new FileSystemApi().create("Notes")).toEqual(folder);
	expect(request).toHaveBeenCalledWith("/api/filesystem/new", {
		method: "POST",
		headers: { "X-Notes-App": "1", "Content-Type": "application/json" },
		body: JSON.stringify("Notes"),
	});
});

it("reports a failed folder change to the caller", async () => {
	vi.stubGlobal("fetch", async () => Response.json({ message: "Folder unavailable" }, { status: 400 }));
	await expect(new FileSystemApi().open()).rejects.toThrow("Folder unavailable");
});
