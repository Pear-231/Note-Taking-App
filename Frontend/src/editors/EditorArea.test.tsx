// @vitest-environment jsdom
import { EditorView } from "@codemirror/view";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { FilesApi } from "../api/filesApi";
import { EditorArea } from "./EditorArea";
import { EditorManager } from "./EditorManager";
import { appendText, findSource, source } from "./editorTest";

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

it("restores the active end of a backwards selection when returning to the Text Editor", async () => {
	const user = setup();
	await findSource("Second");
	await user.selectOptions(screen.getByRole("combobox", { name: "Editor mode" }), "Text Editor");
	const editor = () => EditorView.findFromDOM(source("Second").closest<HTMLElement>(".cm-editor")!)!;
	act(() => editor().dispatch({ selection: { anchor: 5, head: 1 } }));
	await user.click(screen.getByTitle("Notes/First/Rome.md"));
	await user.click(screen.getByTitle("Notes/Second/Rome.md"));
	expect(editor().state.selection.main).toMatchObject({ anchor: 5, head: 1 });
	expect(screen.getByText("Ln 1, Col 2")).toBeTruthy();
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

it("reveals Markdown in the active list item while formatting neighbouring blocks", async () => {
	setup();
	const control = await findSource("Second");
	const editor = EditorView.findFromDOM(control.closest<HTMLElement>(".cm-editor")!)!;
	const text = "- **First**\n- **Second**\n\n~~Done~~";
	act(() => editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: text } }));
	act(() => editor.dispatch({ selection: { anchor: 5 } }));
	act(() => editor.focus());
	await vi.waitFor(() => {
		const lines = control.querySelectorAll(".cm-line");
		expect(lines[0].textContent).toContain("**First**");
		expect(lines[1].textContent).not.toContain("**");
		expect(lines[3].textContent).not.toContain("~~");
	});
	expect(editor.state.doc.toString()).toBe(text);
	expect(editor.state.selection.main.head).toBe(5);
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

it("previews the unsaved draft without loading remote images and keeps the view per tab", async () => {
	const user = setup();
	appendText(await findSource("Second"), "\n\n**Draft**\n\n![Remote](https://example.com/image.png)");
	const mode = () => screen.getByRole<HTMLSelectElement>("combobox", { name: "Editor mode" });
	await user.selectOptions(mode(), "Markdown Preview");
	const preview = await screen.findByRole("article");
	expect(preview.querySelector("strong")?.textContent).toBe("Draft");
	expect(preview.querySelector("img")).toBeNull();
	await user.click(screen.getByTitle("Notes/First/Rome.md"));
	expect(mode().value).toBe("Markdown Editor");
	await user.click(screen.getByTitle("Notes/Second/Rome.md"));
	expect(mode().value).toBe("Markdown Preview");
});

it("keeps the preview readable when a local image fails and preserves the draft", async () => {
	const user = setup();
	const markdown = "\n\n| Place | Date |\n| --- | --- |\n| Rome | Friday |\n\n![Map](Rome.assets/map.png)";
	appendText(await findSource("Second"), markdown);
	const mode = () => screen.getByRole("combobox", { name: "Editor mode" });
	await user.selectOptions(mode(), "Markdown Preview");
	expect(screen.getByRole("region", { name: "Markdown table" }).contains(screen.getByRole("table"))).toBe(true);
	fireEvent.error(screen.getByRole("img", { name: "Map" }));
	expect(screen.getByText("Image unavailable · Map")).toBeTruthy();
	await user.selectOptions(mode(), "Text Editor");
	const raw = screen.getByLabelText("Rome.md", { selector: ".cm-content" });
	const editor = EditorView.findFromDOM(raw.closest<HTMLElement>(".cm-editor")!)!;
	expect(editor.state.doc.toString()).toBe("Second" + markdown);
});

it("groups tab actions and restores focus after keyboard navigation", async () => {
	const user = setup();
	await findSource("Second");
	const active = screen.getByTitle("Notes/Second/Rome.md");
	await user.click(active);
	await user.pointer({ target: active, keys: "[MouseRight]" });
	expect(screen.getByRole("separator")).toBeTruthy();
	expect(screen.getByRole("menuitem", { name: "Close" }).querySelector("kbd")?.textContent).toBe("Alt+W");
	await user.keyboard("{ArrowDown}{ArrowDown}");
	expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Close All" }));
	await user.keyboard("{End}");
	expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Reveal in File Explorer" }));
	await user.keyboard("{Escape}");
	expect(screen.queryByRole("menu")).toBeNull();
	expect(document.activeElement).toBe(active);
});

it("distinguishes duplicate names and identifies the unsaved tab after switching", async () => {
	const user = setup();
	appendText(await findSource("Second"), " draft");
	const first = screen.getByTitle("Notes/First/Rome.md");
	const second = screen.getByTitle("Notes/Second/Rome.md");
	expect(first.textContent).toContain("First");
	expect(second.textContent).toContain("Second");
	await user.click(first);
	expect(first.getAttribute("aria-selected")).toBe("true");
	expect(second.getAttribute("aria-description")).toBe("Unsaved changes");
	await user.keyboard("{End}");
	expect(second.getAttribute("aria-selected")).toBe("true");
	await user.keyboard("{Home}");
	expect(first.getAttribute("aria-selected")).toBe("true");
});

it("tracks the caret and counts body words across editor modes", async () => {
	const user = setup();
	const body = await findSource("Second");
	const status = () => screen.getByLabelText("Editor status").textContent;
	expect(status()).toContain("1 word");
	await user.type(screen.getByLabelText("Note title"), "My trip");
	expect(status()).toContain("Title");
	appendText(body, "\n## Ancient Rome");
	expect(status()).toContain("Ln 2, Col 16");
	expect(status()).toContain("3 words");
	const mode = screen.getByRole("combobox", { name: "Editor mode" });
	await user.selectOptions(mode, "Text Editor");
	expect(status()).toContain("3 words");
	expect(status()).toContain("Text Editor");
	await user.selectOptions(mode, "Markdown Preview");
	expect(status()).toBe("3 wordsMarkdown Preview");
});
