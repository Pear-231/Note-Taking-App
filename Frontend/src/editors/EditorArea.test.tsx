// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { FilesApi } from "../api/filesApi";
import { EditorArea } from "./EditorArea";
import { EditorManager } from "./EditorManager";

afterEach(cleanup);

function setup() {
	const files = new FilesApi("root");
	vi.spyOn(files, "read").mockImplementation(async id => ({
		id, name: "Rome.md", relative: id + "/Rome.md", path: "Notes/" + id + "/Rome.md", text: id,
	}));
	const manager = new EditorManager(files);
	manager.open("First", "Rome.md");
	manager.open("Second", "Rome.md");
	render(<EditorArea manager={manager} />);
	return userEvent.setup();
}

it("shows full paths and opens the selected source read-only", async () => {
	const user = setup();
	expect((await screen.findByDisplayValue("Second")).hasAttribute("readonly")).toBe(true);
	await user.click(screen.getByTitle("Notes/First/Rome.md"));
	expect(screen.getByDisplayValue("First")).toBeTruthy();
	expect(screen.getAllByRole("tab")).toHaveLength(2);
});

it("switches by keyboard and returns to the previous tab after a middle click", async () => {
	const user = setup();
	await screen.findByDisplayValue("Second");
	await user.click(screen.getByTitle("Notes/Second/Rome.md"));
	await user.keyboard("{ArrowLeft}");
	expect(screen.getByDisplayValue("First")).toBeTruthy();
	await user.pointer({ target: screen.getByTitle("Notes/First/Rome.md"), keys: "[MouseMiddle]" });
	expect(screen.getByDisplayValue("Second")).toBeTruthy();
	expect(screen.getAllByRole("tab")).toHaveLength(1);
});

it("closes tabs to the right of the clicked tab", async () => {
	const user = setup();
	await screen.findByDisplayValue("Second");
	await user.pointer({ target: screen.getByTitle("Notes/First/Rome.md"), keys: "[MouseRight]" });
	await user.click(screen.getByRole("menuitem", { name: "Close to the Right" }));
	expect(screen.getByDisplayValue("First")).toBeTruthy();
	expect(screen.getAllByRole("tab")).toHaveLength(1);
});
