// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { NotesExplorerTree } from "./NotesExplorerTree";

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
	render(<NotesExplorerTree />);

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
