// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { CommandService } from "../../commands/CommandService";
import { ExplorerPanel } from "../../ExplorerPanel";
import { FileExplorerTree } from "./FileExplorerTree";

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

it("expands a folder, moves focus and selects its note using the keyboard", async () => {
	const user = userEvent.setup();
	const request = vi.fn<typeof fetch>()
		.mockResolvedValueOnce(Response.json([{ id: "history", name: "History", treeNodeType: "Folder", hasChildren: true }]))
		.mockResolvedValueOnce(Response.json([{ id: "rome", name: "Rome", treeNodeType: "Note", hasChildren: false }]));
	vi.stubGlobal("fetch", request);
	render(<FileExplorerTree />);

	const folder = await screen.findByRole("treeitem", { name: "History" });
	expect(screen.queryByRole("treeitem", { name: "Rome" })).toBeNull();
	await user.tab();
	await user.keyboard("{ArrowRight}");
	const note = await screen.findByRole("treeitem", { name: "Rome" });
	expect(folder.getAttribute("aria-expanded")).toBe("true");

	await user.keyboard("{ArrowDown}");
	await waitFor(() => expect(document.activeElement).toBe(note));
	await user.keyboard("{Control>}[Space]{/Control}");
	expect(note.getAttribute("aria-selected")).toBe("true");
});

async function renderExplorer() {
	const user = userEvent.setup();
	const request = vi.fn(async (url: string, options?: RequestInit) => {
		if (options?.method === "POST") return Response.json("result");
		return Response.json(url.includes("?") ? [] : [
			{ id: "archive", name: "Archive", treeNodeType: "Folder", hasChildren: false },
			{ id: "rome", name: "Rome.md", treeNodeType: "Note", hasChildren: false },
		]);
	});
	vi.stubGlobal("fetch", request);
	const commands = new CommandService();
	render(<div onKeyDown={event => commands.handleShortcut(event.nativeEvent)}>
		<ExplorerPanel visible>
			<FileExplorerTree commands={commands} folder={{ id: "rootId", path: "Notes", revision: 0, isUnavailable: false }} />
		</ExplorerPanel>
	</div>);
	const note = await screen.findByText("Rome.md");
	return { user, request, note };
}

it("selects the stem on rename and preserves the extension", async () => {
	const { user, request, note } = await renderExplorer();
	await user.pointer({ target: note, keys: "[MouseRight]" });
	await user.click(screen.getByRole("menuitem", { name: "Rename" }));
	await user.keyboard("Republic{Enter}");
	expect(request).toHaveBeenCalledWith("/api/files/rootId/rome/rename",
		expect.objectContaining({ body: JSON.stringify("Republic.md") }));
});

it("cuts a note and pastes it into another folder", async () => {
	const { user, request, note } = await renderExplorer();
	await user.pointer({ target: note, keys: "[MouseRight]" });
	await user.click(screen.getByRole("menuitem", { name: "Cut" }));
	await user.pointer({ target: screen.getByText("Archive"), keys: "[MouseRight]" });
	await user.click(screen.getByRole("menuitem", { name: "Paste" }));
	expect(request).toHaveBeenCalledWith("/api/files/rootId/rome/move",
		expect.objectContaining({ body: JSON.stringify({ parentId: "archive" }) }));
});

it("requires confirmation before recycling a note", async () => {
	const { user, request, note } = await renderExplorer();
	const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
	vi.stubGlobal("confirm", confirm);
	for (const approved of [false, true]) {
		await user.pointer({ target: note, keys: "[MouseRight]" });
		await user.click(screen.getByRole("menuitem", { name: "Delete" }));
		expect(request.mock.calls.some(([url]) => url.endsWith("/rome/recycle"))).toBe(approved);
	}
	expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Rome.md"));
});

it("scopes shortcuts to the focused row and leaves the inline input alone", async () => {
	const { user, request, note } = await renderExplorer();
	await user.click(note);
	await user.keyboard("{F2}");
	expect(screen.getByLabelText("Rename")).toBe(document.activeElement);
	await user.keyboard("{Delete}{Escape}");
	expect(screen.queryByLabelText("Rename")).toBeNull();
	await user.click(screen.getByText("Rome.md"));
	await user.keyboard("{Control>}x{/Control}");
	await user.click(screen.getByText("Archive"));
	await user.keyboard("{Control>}v{/Control}");
	expect(request).toHaveBeenCalledWith("/api/files/rootId/rome/move",
		expect.objectContaining({ body: JSON.stringify({ parentId: "archive" }) }));
});

it("creates at the root when right-clicking empty panel space after selecting a folder", async () => {
	const { user, request } = await renderExplorer();
	await user.click(screen.getByText("Archive"));
	await user.pointer({ target: screen.getByRole("complementary", { name: "File Explorer" }), keys: "[MouseRight]" });
	expect(screen.queryByRole("menuitem", { name: "Delete" })).toBeNull();
	await user.click(screen.getByRole("menuitem", { name: "New File" }));
	await user.keyboard("Draft.md{Enter}");
	expect(request).toHaveBeenCalledWith("/api/files/rootId/create",
		expect.objectContaining({ body: JSON.stringify({ parentId: null, name: "Draft.md", isFolder: false }) }));
});

it("offers root actions from the heading when the filter has no matches", async () => {
	const user = userEvent.setup();
	vi.stubGlobal("fetch", async () => Response.json({ entries: [], skipped: 0 }));
	render(<ExplorerPanel visible>
		<FileExplorerTree filter="missing" folder={{ id: "rootId", path: "Notes", revision: 0, isUnavailable: false }} />
	</ExplorerPanel>);
	await screen.findByText("No matching files or folders");
	await user.pointer({ target: screen.getByRole("heading"), keys: "[MouseRight]" });
	await user.click(screen.getByRole("menuitem", { name: "New Folder" }));
	expect(screen.getByLabelText("New folder name")).toBe(document.activeElement);
});

it("shows file shortcuts and wraps between the first and last explorer actions", async () => {
	const { user, note } = await renderExplorer();
	await user.pointer({ target: note, keys: "[MouseRight]" });
	expect(screen.getByRole("menuitem", { name: "Rename" }).querySelector("kbd")?.textContent).toBe("F2");
	await user.keyboard("{ArrowUp}");
	expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Copy Relative Path" }));
	await user.keyboard("{Home}");
	expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Cut" }));
});
