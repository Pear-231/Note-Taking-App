// @vitest-environment jsdom
import { appendText, findSource, source } from "./editorTest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
	expect((await findSource("Second")).hasAttribute("readonly")).toBe(false);
	await user.click(screen.getByTitle("Notes/First/Rome.md"));
	expect(source("First")).toBeTruthy();
	expect(screen.getAllByRole("tab")).toHaveLength(2);
});

it("switches by keyboard and returns to the previous tab after a middle click", async () => {
	const user = setup();
	await findSource("Second");
	await user.click(screen.getByTitle("Notes/Second/Rome.md"));
	await user.keyboard("{ArrowLeft}");
	expect(source("First")).toBeTruthy();
	await user.pointer({ target: screen.getByTitle("Notes/First/Rome.md"), keys: "[MouseMiddle]" });
	expect(source("Second")).toBeTruthy();
	expect(screen.getAllByRole("tab")).toHaveLength(1);
});

it("closes tabs to the right of the clicked tab", async () => {
	const user = setup();
	await findSource("Second");
	await user.pointer({ target: screen.getByTitle("Notes/First/Rome.md"), keys: "[MouseRight]" });
	await user.click(screen.getByRole("menuitem", { name: "Close to the Right" }));
	expect(source("First")).toBeTruthy();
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
	await findSource("Second");
	await user.pointer({ target: screen.getByTitle("Notes/First/Rome.md"), keys: "[MouseRight]" });
	await user.click(screen.getByRole("menuitem", { name: "Close" }));
	expect(source("Second")).toBeTruthy();
	expect(screen.getAllByRole("tab")).toHaveLength(1);
});

it("keeps separate title and body drafts while switching between identical filenames", async () => {
	const user = setup();
	await findSource("Second");
	await user.type(screen.getByLabelText("Note title"), "Rome");
	appendText(source("Second"), " draft");
	await user.click(screen.getByTitle("Notes/First/Rome.md"));
	expect(source("First")).toBeTruthy();
	expect(screen.queryByDisplayValue("Rome")).toBeNull();
	await user.click(screen.getByTitle("Notes/Second/Rome.md"));
	expect(screen.getByDisplayValue("Rome")).toBeTruthy();
	expect(source("Second draft")).toBeTruthy();
	expect(screen.getByLabelText("Unsaved changes")).toBeTruthy();
});

it("restores the edited field with per-tab undo and redo after switching", async () => {
	const user = setup();
	await findSource("Second");
	await user.type(screen.getByLabelText("Note title"), "Rome");
	appendText(source("Second"), "!");
	await user.click(screen.getByTitle("Notes/First/Rome.md"));
	await user.click(screen.getByTitle("Notes/Second/Rome.md"));
	source("Second!").focus();
	await user.keyboard("{Control>}z{/Control}");
	expect(source("Second")).toBeTruthy();
	await user.keyboard("{Control>}z{/Control}");
	expect(screen.getByLabelText("Note title")).toBe(document.activeElement);
	expect(screen.queryByDisplayValue("Rome")).toBeNull();
	await user.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
	expect(screen.getByDisplayValue("Rome")).toBeTruthy();
});

it("previews local images only and lets the writer repair an outdated folder name", async () => {
	const user = setup();
	appendText(await findSource("Second"), "\n![a](Old.assets/test.gif)\n![b](https://example.org/b.jpg)\n![c](c.webp)\n`![d](d.jpg)`");
	const image = screen.getByRole("img");
	expect(image.getAttribute("src")).toContain("relative=Old.assets%2Ftest.gif");
	fireEvent.error(image);
	await user.click(screen.getByRole("button", { name: "Use Rome.assets/test.gif" }));
	expect(screen.getByRole("img").getAttribute("src")).toContain("relative=Rome.assets%2Ftest.gif");
});
