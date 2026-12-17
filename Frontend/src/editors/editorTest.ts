import { EditorView } from "@codemirror/view";
import { act, waitFor } from "@testing-library/react";
import { expect } from "vitest";

Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

export function source(text: string) {
	const element = document.querySelector<HTMLElement>(".cm-content")!;
	expect(EditorView.findFromDOM(element)?.state.doc.toString()).toBe(text);
	return element;
}

export function findSource(text: string) {
	return waitFor(() => source(text));
}

export function appendText(element: HTMLElement, insert: string) {
	const view = EditorView.findFromDOM(element)!;
	act(() => {
		view.focus();
		const from = view.state.doc.length;
		view.dispatch({ changes: { from, insert }, selection: { anchor: from + insert.length }, userEvent: "input.type" });
	});
}
