// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import App from "./App";

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

it("opens and closes the selected folder", async () => {
	const user = userEvent.setup();
	const folder = { id: "1", path: "C:\\Notes", revision: 0 };
	let current: typeof folder | null = null;
	vi.stubGlobal("fetch", async (url: string) => {
		if (url === "/api/filesystem/open") current = folder;
		if (url === "/api/filesystem/close") current = null;
		if (url.startsWith("/api/tree"))
			return Response.json([{ id: "2", name: "Example.md", treeNodeType: "Note", hasChildren: false }]);
		return Response.json(current);
	});

	render(<App />);
	const open = screen.getByRole("button", { name: "Open Folder" });
	await waitFor(() => expect(open.matches(":disabled")).toBe(false));
	expect(screen.queryByRole("tree")).toBeNull();
	await user.click(open);
	expect(await screen.findByRole("treeitem", { name: "Example.md" })).toBeTruthy();
	expect(await screen.findByText(folder.path)).toBeTruthy();
	await user.click(screen.getByRole("button", { name: "Close Folder" }));
	await waitFor(() => expect(screen.queryByText(folder.path)).toBeNull());
	expect(screen.queryByRole("tree")).toBeNull();
});

it("refreshes the tree after an external change", async () => {
	let revision = 0;
	vi.stubGlobal("fetch", async (url: string) => {
		if (url === "/api/filesystem") return Response.json({ id: "1", path: "Notes", revision });
		return Response.json([{ id: "2", name: revision ? "New.md" : "Old.md", treeNodeType: "Note", hasChildren: false }]);
	});

	render(<App />);
	await screen.findByText("Old.md");
	revision++;
	await screen.findByText("New.md", {}, { timeout: 3000 });
	expect(screen.queryByText("Old.md")).toBeNull();
});
