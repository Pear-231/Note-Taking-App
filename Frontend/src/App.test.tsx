// @vitest-environment jsdom
import { StrictMode } from "react";
import { appendText, findSource, source } from "./editors/editorTest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { watchFolder } from "./api/folderNotifications";
import App from "./App";

vi.mock("./api/folderNotifications", () => ({ watchFolder: vi.fn(() => () => {}) }));

afterEach(() => {
	cleanup();
	localStorage.clear();
	vi.unstubAllGlobals();
});

it("opens and closes the selected folder", async () => {
	const user = userEvent.setup();
	const folder = { id: "1", path: "C:\\Notes", revision: 0 };
	let current: typeof folder | null = null;
	vi.stubGlobal("fetch", async (url: string) => {
		if (url === "/api/filesystem/recent") return Response.json({ paths: [], warning: null });
		if (url === "/api/filesystem/open") current = folder;
		if (url === "/api/filesystem/close") current = null;
		if (url.startsWith("/api/tree"))
			return Response.json([{ id: "2", name: "Example.md", treeNodeType: "Note", hasChildren: false }]);
		return Response.json(current);
	});

	render(<App />);
	await user.click(screen.getByText("File"));
	const open = screen.getByRole("menuitem", { name: "Open Folder" });
	await waitFor(() => expect(open.matches(":disabled")).toBe(false));
	expect(screen.queryByRole("tree")).toBeNull();
	await user.click(open);
	expect(await screen.findByRole("treeitem", { name: "Example.md" })).toBeTruthy();
	expect(await screen.findByTitle(folder.path)).toBeTruthy();
	await user.click(screen.getByRole("button", { name: "New Folder" }));
	expect(screen.getByLabelText("New folder name")).toBe(document.activeElement);
	await user.keyboard("{Escape}");
	expect(screen.queryByLabelText("New folder name")).toBeNull();
	await user.click(screen.getByRole("button", { name: "Collapse All" }));
	await user.click(screen.getByText("File"));
	await user.click(screen.getByRole("menuitem", { name: "Close Folder" }));
	await waitFor(() => expect(screen.queryByTitle(folder.path)).toBeNull());
	expect(screen.queryByRole("tree")).toBeNull();
});

it("refreshes the tree after an external change", async () => {
	let revision = 0;
	vi.stubGlobal("fetch", async (url: string) => {
		if (url === "/api/filesystem/recent") return Response.json({ paths: [], warning: null });
		if (url === "/api/filesystem") return Response.json({ id: "1", path: "Notes", revision });
		return Response.json([{ id: "2", name: revision ? "New.md" : "Old.md", treeNodeType: "Note", hasChildren: false }]);
	});

	render(<App />);
	await screen.findByText("Old.md");
	revision++;
	act(() => vi.mocked(watchFolder).mock.calls.at(-1)![0](
		{ id: "1", path: "Notes", revision, isUnavailable: false }, ["root"]
	));
	await screen.findByText("New.md", {}, { timeout: 3000 });
	expect(screen.queryByText("Old.md")).toBeNull();
});

it("opens a recently used folder without another dialog", async () => {
	const user = userEvent.setup();
	const folder = { id: "1", path: "C:\\History", revision: 0 };
	let opened = false;
	vi.stubGlobal("fetch", async (url: string, options?: RequestInit) => {
		if (url === "/api/filesystem/recent") {
			if (!options) return Response.json({ paths: [folder.path], warning: null });
			opened = options.method === "POST" && options.body === JSON.stringify(folder.path);
		}
		if (url.startsWith("/api/tree")) return Response.json([]);
		return Response.json(opened ? folder : null);
	});

	render(<App />);
	await user.click(screen.getByText("File"));
	await user.click(await screen.findByRole("menuitem", { name: folder.path }));
	expect(await screen.findByRole("tree")).toBeTruthy();
});

it("reports a missing root instead of showing an empty tree", async () => {
	vi.stubGlobal("fetch", async (url: string) => url.endsWith("/recent")
		? Response.json({ paths: [], warning: null })
		: Response.json({ id: "1", path: "Notes", revision: 1, isUnavailable: true }));

	render(<App />);
	expect((await screen.findByRole("alert")).textContent).toContain("Folder unavailable");
	expect(screen.queryByRole("tree")).toBeNull();
});

it("retains the resized explorer when hidden and reopened from View", async () => {
	vi.stubGlobal("fetch", async () => Response.json(null));
	const user = userEvent.setup();
	render(<App />);
	const divider = screen.getByRole("separator");
	divider.focus();
	await user.keyboard("{ArrowRight}");
	expect(divider.getAttribute("aria-valuenow")).toBe("296");
	await user.click(screen.getByLabelText("Toggle Explorer"));
	expect(screen.queryByRole("separator")).toBeNull();
	await user.click(screen.getByText("View"));
	await user.click(screen.getByText("Show Explorer"));
	expect(screen.getByRole("separator").getAttribute("aria-valuenow")).toBe("296");
});

it("offers folder actions in the empty explorer and dismisses the menu with Escape", async () => {
	const user = userEvent.setup();
	vi.stubGlobal("fetch", async (url: string) => Response.json(url.endsWith("/recent") ? { paths: [] } : null));
	render(<App />);
	await screen.findByText("No folder open");
	await user.click(screen.getByText("File"));
	await user.keyboard("{ArrowDown}");
	expect(document.activeElement?.textContent).toBe("New Folder");
	await user.keyboard("{Escape}");
	expect(screen.queryByRole("menu")).toBeNull();
	await user.click(screen.getByText("New Folder"));
	expect(screen.getByLabelText("Folder name")).toBe(document.activeElement);
	await user.click(screen.getByText("Cancel"));
	expect(screen.getByText("No folder open")).toBeTruthy();
});

it("creates a file inside the folder targeted by the context menu", async () => {
	const user = userEvent.setup();
	const request = vi.fn(async (url: string, options?: RequestInit) => {
		if (url.endsWith("/recent")) return Response.json({ paths: [] });
		if (url === "/api/filesystem") return Response.json({ id: "active", path: "Notes", revision: 0 });
		if (url.includes("/document?")) return Response.json({ id: "new", name: "Rome.md", text: "", relative: "History/Rome.md", path: "Notes/History/Rome.md" });
		if (options?.method === "POST") return Response.json("new");
		return Response.json(url.includes("?") ? [] : [{ id: "history", name: "History", treeNodeType: "Folder", hasChildren: false }]);
	});
	vi.stubGlobal("fetch", request);
	render(<App />);
	await user.pointer({ target: await screen.findByText("History"), keys: "[MouseRight]" });
	await user.click(screen.getByRole("menuitem", { name: "New File" }));
	await user.type(screen.getByLabelText("New file name"), "Rome{Enter}");
	await waitFor(() => expect(request).toHaveBeenCalledWith("/api/files/active/create",
		expect.objectContaining({ body: JSON.stringify({ parentId: "history", name: "Rome", isFolder: false }) })));
});

it("opens files on a single click and reuses the tab on a second click", async () => {
	const user = userEvent.setup();
	const note = { id: "note", name: "Test.md", text: "# Text", relative: "Test.md", path: "Notes/Test.md" };
	vi.stubGlobal("fetch", async (url: string) => {
		if (url.endsWith("/recent")) return Response.json({ paths: [] });
		if (url === "/api/filesystem") return Response.json({ id: "1", path: "Notes" });
		if (url.includes("/document?")) return Response.json(note);
		return Response.json([{ ...note, treeNodeType: "Note", hasChildren: false }]);
	});

	render(<App />);
	const row = await screen.findByRole("treeitem", { name: "Test.md" });
	await user.click(row);
	await findSource("# Text");
	await user.click(row);
	expect(screen.getAllByRole("tab")).toHaveLength(1);
});

it("disables document commands until a tab opens and keeps file shortcuts out of the editor", async () => {
	const user = userEvent.setup();
	const note = { id: "note", name: "Rome.md", text: "Republic", relative: "Rome.md", path: "Notes/Rome.md" };
	vi.stubGlobal("fetch", async (url: string) => {
		if (url.endsWith("/recent")) return Response.json({ paths: [] });
		if (url === "/api/filesystem") return Response.json({ id: "1", path: "Notes" });
		if (url.includes("/document?")) return Response.json(note);
		return Response.json([{ ...note, treeNodeType: "Note", hasChildren: false }]);
	});
	render(<App />);
	const row = await screen.findByRole("treeitem", { name: note.name });
	const item = (name: string) => screen.getByRole("menuitem", { name });
	await user.click(screen.getByText("File"));
	expect(item("Close Tab").hasAttribute("disabled")).toBe(true);
	await user.click(row);
	const editor = await findSource(note.text);
	appendText(editor, "");
	await user.keyboard("{F2}{Delete}");
	expect(screen.queryByLabelText("Rename")).toBeNull();
	await user.click(screen.getByText("Edit"));
	expect(item("Delete").hasAttribute("disabled")).toBe(true);
	await user.click(screen.getByText("File"));
	await user.click(item("Close Tab"));
	expect(screen.queryByRole("tab")).toBeNull();
	await user.keyboard("{Control>}b{/Control}");
	expect(screen.queryByRole("tree")).toBeNull();
});

it("keeps a newly opened menu focused after cancelling a filename", async () => {
	const user = userEvent.setup();
	vi.stubGlobal("fetch", async (url: string) => {
		if (url.endsWith("/recent")) return Response.json({ paths: [] });
		if (url === "/api/filesystem") return Response.json({ id: "1", path: "Notes" });
		return Response.json([{ id: "note", name: "A.md", treeNodeType: "Note", hasChildren: false }]);
	});
	render(<App />);
	await screen.findByRole("treeitem", { name: "A.md" });
	await user.click(screen.getByRole("button", { name: "New File" }));
	const frames: FrameRequestCallback[] = [];
	vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => frames.push(callback));
	await user.keyboard("{Escape}");
	await user.click(screen.getByText("View"));
	expect(frames.length).toBeGreaterThan(0);
	act(() => frames.forEach(callback => callback(0)));
	expect(screen.getByRole("menuitem", { name: "Collapse All" })).toBeTruthy();
});

it("protects dirty drafts on unload, cancelled folder changes and remote folder switches", async () => {
	const user = userEvent.setup();
	const note = { id: "1", name: "A.md", text: "Text", relative: "A.md", path: "Notes/A.md" };
	const request = vi.fn(async (url: string) => {
		if (url.endsWith("/recent")) return Response.json({ paths: [] });
		if (url === "/api/filesystem") return Response.json({ id: "active", path: "Notes" });
		if (url.includes("/document?")) return Response.json(note);
		return Response.json([{ ...note, treeNodeType: "Note", hasChildren: false }]);
	});
	vi.stubGlobal("fetch", request);
	render(<App />);
	await user.click(await screen.findByRole("treeitem", { name: "A.md" }));
	appendText(await findSource("Text"), " draft");
	expect(window.dispatchEvent(new Event("beforeunload", { cancelable: true }))).toBe(false);
	await user.click(screen.getByText("File"));
	await user.click(screen.getByRole("menuitem", { name: "Close Folder" }));
	expect(screen.getByRole("dialog").textContent).toContain("A.md");
	await user.click(screen.getByRole("button", { name: "Cancel" }));
	expect(request.mock.calls.some(([url]) => url.endsWith("/close"))).toBe(false);
	act(() => vi.mocked(watchFolder).mock.calls.at(-1)![0](null, null));
	expect(source("Text draft")).toBeTruthy();
	expect(screen.getByText(/Folder changed elsewhere/)).toBeTruthy();
	await user.click(screen.getByRole("tab"));
	await user.keyboard("{Control>}z{/Control}");
	expect(source("Text")).toBeTruthy();
	expect(window.dispatchEvent(new Event("beforeunload", { cancelable: true }))).toBe(true);
});

it("retries against fresh IDs after reconnecting to the same folder without rebasing a draft", async () => {
	const user = userEvent.setup();
	const note = { id: "old", name: "A.md", text: "Text", relative: "A.md", path: "Notes/A.md", revision: "original" };
	const request = vi.fn(async (url: string, options?: RequestInit) => {
		if (url.endsWith("/recent")) return Response.json({ paths: [] });
		if (url === "/api/filesystem") return Response.json({ id: "first", path: "Notes" });
		if (url.endsWith("/old/save")) throw new Error("Offline");
		if (url.endsWith("/new/save") && options?.method === "POST") return Response.json({ revision: "written", conflict: false });
		if (url.includes("/document?")) return Response.json(url.includes("/second/")
			? { ...note, id: "new", text: "Other", revision: "other" } : note);
		return Response.json([{ ...note, treeNodeType: "Note", hasChildren: false }]);
	});
	vi.stubGlobal("fetch", request);
	render(<App />);
	await user.click(await screen.findByRole("treeitem", { name: "A.md" }));
	appendText(await findSource("Text"), " draft");
	await user.keyboard("{Control>}s{/Control}");
	await screen.findByText(/Offline/);
	act(() => vi.mocked(watchFolder).mock.calls.at(-1)![0](
		{ id: "second", path: "Notes", revision: 0, isUnavailable: false }, null
	));
	await screen.findByText(/File changed on disk/);
	await user.click(screen.getByText("Retry Save"));
	const call = request.mock.calls.find(([url]) => url === "/api/files/second/new/save");
	expect(JSON.parse(call![1]!.body as string)).toMatchObject({ revision: "original", content: { text: "Text draft" } });
});

it("saves a copy with Ctrl+Shift+S and directs the next Ctrl+S to that copy", async () => {
	const user = userEvent.setup();
	const file = { id: "source", name: "A.md", path: "Notes/A.md", relative: "A.md", text: "Source", revision: "1" };
	const request = vi.fn(async (url: string, options?: RequestInit) => {
		if (url.endsWith("/recent")) return Response.json({ paths: [] });
		if (url === "/api/filesystem") return Response.json({ id: "active", path: "Notes" });
		if (url.includes("/document?")) return Response.json(file);
		if (url.endsWith("/save-as")) return Response.json({
			id: "copy", name: "B.md", path: "Other/B.md", relative: "", revision: "2",
			text: JSON.parse(options!.body as string).content.text,
		});
		if (url.endsWith("/copy/save")) return Response.json({ revision: "3", conflict: false });
		return Response.json([{ ...file, treeNodeType: "Note", hasChildren: false }]);
	});
	vi.stubGlobal("fetch", request);
	render(<App />);
	await user.click(await screen.findByRole("treeitem", { name: file.name }));
	appendText(await findSource("Source"), " draft");
	await user.keyboard("{Control>}{Shift>}s{/Shift}{/Control}");
	const copy = await screen.findByRole("textbox", { name: "B.md" });
	appendText(copy, " copy");
	await user.keyboard("{Control>}s{/Control}");
	const call = request.mock.calls.find(([url]) => url === "/api/files/active/copy/save");
	expect(JSON.parse(call![1]!.body as string)).toMatchObject({ revision: "2", content: { text: "Source draft copy" } });
	expect(screen.getAllByRole("tab")).toHaveLength(2);
	await user.click(screen.getByTitle(file.path));
	expect(source("Source draft")).toBeTruthy();
	expect(screen.getByLabelText("Unsaved changes")).toBeTruthy();
});

it("adds a mixed selection from File and opens only supported copies", async () => {
	const user = userEvent.setup();
	const files = [
		{ id: "a", name: "Export (1).md" },
		{ id: "b", name: "Book.pdf" },
		{ id: "c", name: "Notes.TXT" },
		{ id: "d", name: "Map.png" },
	];
	let added = false;
	const request = vi.fn(async (url: string, options?: RequestInit) => {
		if (url.endsWith("/recent")) return Response.json({ paths: [] });
		if (url === "/api/filesystem") return Response.json({ id: "active", path: "Notes" });
		if (url.endsWith("/add") && options?.method === "POST") {
			added = true;
			return Response.json({ added: files, warnings: [], errors: [] });
		}
		if (url.includes("/document?")) {
			const file = files.find(item => url.endsWith("id=" + item.id))!;
			return Response.json({ ...file, text: file.id, path: "Notes/" + file.name, relative: file.name });
		}
		return Response.json(added ? files.map(file => ({ ...file, treeNodeType: "Note", hasChildren: false })) : []);
	});
	vi.stubGlobal("fetch", request);
	render(<App />);
	await screen.findByRole("tree");
	await user.click(screen.getByText("File"));
	await user.click(screen.getByRole("menuitem", { name: "Add" }));
	expect(request).toHaveBeenCalledWith("/api/files/active/add",
		expect.objectContaining({ body: JSON.stringify({ parentId: null }) }));
	await findSource("c");
	await user.click(await screen.findByRole("treeitem", { name: "Book.pdf" }));
	expect(screen.getByRole("treeitem", { name: "Map.png" })).toBeTruthy();
	expect(screen.getAllByRole("tab")).toHaveLength(2);
	expect(screen.getByTitle("Notes/Export (1).md")).toBeTruthy();
	expect(request.mock.calls.filter(([url]) => url.includes("/document?"))).toHaveLength(2);
});

it("opens an unopened title match and searches the draft instead of the saved text", async () => {
	const user = userEvent.setup();
	const entry = { id: "note", name: "Trip.md", relative: "Travel/Trip.md", text: "---\ntitle: Forum\n---\nWalk" };
	vi.stubGlobal("fetch", async (url: string) => {
		if (url.endsWith("/recent")) return Response.json({ paths: [] });
		if (url === "/api/filesystem") return Response.json({ id: "1", path: "Notes" });
		if (url.includes("/search?")) return Response.json({ entries: [entry], skipped: 0 });
		if (url.includes("/document?")) return Response.json({ ...entry, path: "Notes/Travel/Trip.md" });
		return Response.json([]);
	});
	render(<StrictMode><App /></StrictMode>);
	await screen.findByTitle("Notes");
	await user.keyboard("{Control>}{Shift>}f{/Shift}{/Control}");
	const search = screen.getByLabelText("Search notes");
	await user.type(search, "Forum");
	await screen.findByRole("button", { name: "Title Forum" });
	await user.keyboard("{Enter}");
	const title = await screen.findByLabelText<HTMLInputElement>("Note title");
	await waitFor(() => expect(document.activeElement).toBe(title));
	expect([title.selectionStart, title.selectionEnd]).toEqual([0, 5]);
	expect(title.value).toBe("Forum");
	await user.clear(title);
	await user.type(title, "Senate");
	expect(await screen.findByText("No matches")).toBeTruthy();
	await user.clear(search);
	await user.type(search, "senate");
	expect(await screen.findByRole("button", { name: "Title Senate" })).toBeTruthy();
});

it("filters unopened folders and returns to a collapsed tree", async () => {
	const user = userEvent.setup();
	const parent = { id: "parent", name: "History", treeNodeType: "Folder", isFolder: true, hasChildren: true };
	const child = { id: "note", name: "Republic.md", parent: parent.id, isFolder: false };
	vi.stubGlobal("fetch", async (url: string) => {
		if (url.endsWith("/recent")) return Response.json({ paths: [] });
		if (url === "/api/filesystem") return Response.json({ id: "1", path: "Notes" });
		if (url.endsWith("/search")) return Response.json({ entries: [parent, child], skipped: 0 });
		return Response.json(url.includes("parentId") ? [child] : [parent]);
	});
	render(<App />);
	await screen.findByRole("treeitem", { name: "History" });
	await user.keyboard("{Control>};{/Control}");
	expect(document.activeElement).toBe(screen.getByLabelText("Filter files and folders"));
	await user.keyboard("repub");
	const match = await screen.findByRole("treeitem", { name: child.name });
	expect(match.querySelector("mark")?.textContent).toBe("Repub");
	expect(screen.getByRole("treeitem", { name: parent.name }).querySelector("mark")).toBeNull();
	await user.keyboard("{ArrowDown}");
	expect(document.activeElement).toBe(match);
	await user.keyboard("{Escape}");
	expect(document.activeElement).toBe(screen.getByLabelText("Filter files and folders"));
	await screen.findByRole("treeitem", { name: "History" });
	expect(screen.queryByRole("treeitem", { name: child.name })).toBeNull();
});

it("shows managed folders and their files on request and keeps them read-only", async () => {
	const user = userEvent.setup();
	const note = { id: "note", name: "Trip.md", treeNodeType: "Note" };
	const assets = { id: "assets", name: "Trip.assets", treeNodeType: "Folder", isFolder: true, hasChildren: true, isAsset: true };
	const image = { id: "image", name: "Map.png", treeNodeType: "Note", isAsset: true, parent: assets.id };
	vi.stubGlobal("fetch", async (url: string) => {
		if (url.endsWith("/recent")) return Response.json({ paths: [] });
		if (url === "/api/filesystem") return Response.json({ id: "1", path: "Notes" });
		const visible = url.includes("showAssets=true");
		if (url.includes("/search")) return Response.json({ entries: visible ? [assets, image, note] : [note] });
		if (url.includes("parentId=assets")) return Response.json(visible ? [image] : []);
		return Response.json(visible ? [assets, note] : [note]);
	});
	render(<App />);
	await screen.findByRole("treeitem", { name: note.name });
	expect(screen.queryByText(assets.name)).toBeNull();
	await user.click(screen.getByText("View"));
	await user.click(screen.getByText("Show Asset Folders"));
	const folder = await screen.findByRole("treeitem", { name: assets.name });
	expect(folder.dataset.asset).toBe("true");
	await user.click(folder);
	const file = await screen.findByRole("treeitem", { name: image.name });
	expect(file.dataset.asset).toBe("true");
	await user.pointer({ keys: "[MouseRight]", target: file });
	for (const name of ["Cut", "Rename", "Delete"])
		expect(screen.getByRole("menuitem", { name }).hasAttribute("disabled")).toBe(true);
	await user.keyboard("{Escape}");
	await user.type(screen.getByLabelText("Filter files and folders"), "Map");
	await screen.findByRole("treeitem", { name: image.name });
	await user.click(screen.getByText("View"));
	await user.click(screen.getByText("Hide Asset Folders"));
	await screen.findByText("No matching files or folders");
	expect(screen.queryByText(image.name)).toBeNull();
	await user.click(screen.getByRole("button", { name: "Clear search" }));
	expect(await screen.findByRole("treeitem", { name: note.name })).toBeTruthy();
	expect(document.activeElement).toBe(screen.getByLabelText("Filter files and folders"));
});

it("refreshes search and FileExplorer when a recycled folder returns with new IDs", async () => {
	const user = userEvent.setup();
	const root = { id: "1", path: "Notes", revision: 0, isUnavailable: false };
	let present = true;
	vi.stubGlobal("fetch", async (url: string) => {
		if (url.endsWith("/recent")) return Response.json({ paths: [] });
		if (url === "/api/filesystem") return Response.json(root);
		const folder = { id: "history" + root.revision, name: "History", treeNodeType: "Folder", hasChildren: true };
		const note = { id: "rome" + root.revision, name: "Rome.md", relative: "History/Rome.md", text: "Forum", treeNodeType: "Note" };
		if (url.includes("/search?")) return Response.json({ entries: present ? [note] : [], skipped: 0 });
		return Response.json(present ? [url.includes("parentId") ? note : folder] : []);
	});
	function notify(exists: boolean) {
		present = exists;
		root.revision++;
		act(() => vi.mocked(watchFolder).mock.calls.at(-1)![0]({ ...root }, ["root"], [{ relative: "History" }]));
	}
	render(<App />);
	await screen.findByRole("treeitem", { name: "History" });
	expect(screen.queryByRole("toolbar", { name: "Sidebar" })).toBeNull();
	await user.selectOptions(screen.getByRole("combobox", { name: "Search scope" }), "notes");
	await user.type(screen.getByLabelText("Search notes"), "Forum");
	await screen.findByText("1 matching file");
	notify(false);
	await screen.findByText("No matches");
	await waitFor(() => expect(screen.queryByTitle("History")).toBeNull());
	notify(true);
	await screen.findByText("1 matching file");
	await user.click(screen.getByLabelText("Search notes"));
	await user.keyboard("{Escape}");
	await user.click(await screen.findByRole("treeitem", { name: "History" }));
	const restored = await screen.findByRole("treeitem", { name: "Rome.md" });
	expect(restored.dataset.id).toBe("rome2");
});

it("navigates grouped menus and skips disabled commands", async () => {
	const user = userEvent.setup();
	vi.stubGlobal("fetch", async (url: string) => Response.json(url.endsWith("/recent") ? { paths: [] } : null));
	render(<App />);
	await screen.findByText("No folder open");
	const file = screen.getByRole("button", { name: "File" });
	file.focus();
	await user.keyboard("{ArrowUp}");
	const open = screen.getByRole("menuitem", { name: "Open Folder" });
	expect(document.activeElement).toBe(open);
	expect(open.querySelector("kbd")?.textContent).toBe("Ctrl+O");
	expect(screen.getByRole("menu").querySelectorAll("[role=separator]")).toHaveLength(3);
	await user.keyboard("{Home}");
	expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "New Folder" }));
	await user.keyboard("{End}");
	expect(document.activeElement).toBe(open);
	await user.keyboard("{ArrowLeft}");
	expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Hide Explorer" }));
	await user.hover(file);
	expect(screen.getByRole("menu", { name: "File" })).toBeTruthy();
	await user.keyboard("{Escape}");
	expect(document.activeElement).toBe(file);
	expect(screen.queryByRole("menu")).toBeNull();
});

it("limits Explorer width without losing the saved preference and dismisses the narrow overlay on open", async () => {
	const user = userEvent.setup();
	const note = { id: "note", name: "Rome.md", text: "Republic", relative: "Rome.md", path: "Notes/Rome.md" };
	vi.stubGlobal("fetch", async (url: string) => {
		if (url.endsWith("/recent")) return Response.json({ paths: [] });
		if (url === "/api/filesystem") return Response.json({ id: "1", path: "Notes" });
		if (url.includes("/document?")) return Response.json(note);
		return Response.json([{ ...note, treeNodeType: "Note", hasChildren: false }]);
	});
	function resize(width: number) {
		vi.stubGlobal("innerWidth", width);
		act(() => { window.dispatchEvent(new Event("resize")); });
	}
	resize(1200);
	const view = render(<App />);
	const divider = () => screen.getByRole("separator", { name: "Explorer width" });
	divider().focus();
	await user.keyboard("{End}");
	expect(divider().getAttribute("aria-valuenow")).toBe("720");
	view.unmount();
	resize(640);
	render(<App />);
	expect(divider().getAttribute("aria-valuenow")).toBe("320");
	resize(1200);
	expect(divider().getAttribute("aria-valuenow")).toBe("720");
	await user.dblClick(divider());
	expect(divider().getAttribute("aria-valuenow")).toBe("280");
	resize(390);
	await user.click(await screen.findByRole("treeitem", { name: note.name }));
	expect(screen.queryByRole("complementary")).toBeNull();
	expect(await findSource(note.text)).toBeTruthy();
});
