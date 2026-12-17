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
	vi.stubGlobal("fetch", async (url: string) => {
		if (url === "/api/filesystem/open") return Response.json(folder);
		if (url.startsWith("/api/tree")) return Response.json([]);
		return Response.json(null);
	});

	render(<App />);
	const open = screen.getByRole("button", { name: "Open Folder" });
	await waitFor(() => expect(open.hasAttribute("disabled")).toBe(false));
	await user.click(open);
	expect(await screen.findByText(folder.path)).toBeTruthy();
	await user.click(screen.getByRole("button", { name: "Close Folder" }));
	await waitFor(() => expect(screen.queryByText(folder.path)).toBeNull());
});
