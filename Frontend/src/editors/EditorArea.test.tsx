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

it("shows full paths and allows editing the selected source", async () => {
	const user = setup();
	expect((await screen.findByDisplayValue("Second")).hasAttribute("readonly")).toBe(false);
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

it("restores paths, active tab and cursor per folder without storing text", async () => {
	const files = new FilesApi("root");
	vi.spyOn(files, "read").mockImplementation(async (id, relative = id) => ({
		id: relative, name: relative, relative, path: "Notes/" + relative, text: "Private text",
	}));
	const first = new EditorManager(files);
	const stop = first.trackSession("Notes");
	first.open("A.md", "A.md");
	first.open("B.md", "B.md");
	first.activate(first.documents[0]);
	await vi.waitFor(() => expect(first.active?.text).toBe("Private text"));
	first.documents[0].selectionStart = 3;
	first.documents[0].selectionEnd = 5;
	stop();
	expect(localStorage.getItem("notes.tabs:Notes")).not.toContain("Private text");
	const next = new EditorManager(files);
	const finish = next.trackSession("Notes");
	await vi.waitFor(() => expect(next.active?.id).toBe("A.md"));
	expect(next.documents.map(tab => tab.relative)).toEqual(["A.md", "B.md"]);
	expect(next.active?.selectionStart).toBe(3);
	expect(next.active?.selectionEnd).toBe(5);
	finish();
	localStorage.clear();
});

it("closes a background tab without changing the active editor", async () => {
	const user = setup();
	await screen.findByDisplayValue("Second");
	await user.pointer({ target: screen.getByTitle("Notes/First/Rome.md"), keys: "[MouseRight]" });
	await user.click(screen.getByRole("menuitem", { name: "Close" }));
	expect(screen.getByDisplayValue("Second")).toBeTruthy();
	expect(screen.getAllByRole("tab")).toHaveLength(1);
});

it("keeps separate title and body drafts while switching between identical filenames", async () => {
	const user = setup();
	await screen.findByDisplayValue("Second");
	await user.type(screen.getByLabelText("Note title"), "Rome");
	await user.type(screen.getByDisplayValue("Second"), " draft");
	await user.click(screen.getByTitle("Notes/First/Rome.md"));
	expect(screen.getByDisplayValue("First")).toBeTruthy();
	expect(screen.queryByDisplayValue("Rome")).toBeNull();
	await user.click(screen.getByTitle("Notes/Second/Rome.md"));
	expect(screen.getByDisplayValue("Rome")).toBeTruthy();
	expect(screen.getByDisplayValue("Second draft")).toBeTruthy();
	expect(screen.getByText(/Saving is not available/)).toBeTruthy();
});

it("restores the edited field with per-tab undo and redo after switching", async () => {
	const user = setup();
	await screen.findByDisplayValue("Second");
	await user.type(screen.getByLabelText("Note title"), "Rome");
	await user.type(screen.getByDisplayValue("Second"), "!");
	await user.click(screen.getByTitle("Notes/First/Rome.md"));
	await user.click(screen.getByTitle("Notes/Second/Rome.md"));
	await user.click(screen.getByDisplayValue("Second!"));
	await user.keyboard("{Control>}z{/Control}");
	expect(screen.getByDisplayValue("Second")).toBeTruthy();
	await user.keyboard("{Control>}z{/Control}");
	expect(screen.getByLabelText("Note title")).toBe(document.activeElement);
	expect(screen.queryByDisplayValue("Rome")).toBeNull();
	await user.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
	expect(screen.getByDisplayValue("Rome")).toBeTruthy();
});
