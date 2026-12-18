import { StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, highlightActiveLine, highlightActiveLineGutter, lineNumbers } from "@codemirror/view";
import type { Match } from "../search/SearchQuery";
import type { EditorManager } from "./EditorManager";
import { imagePreviews } from "./imagePreviews";
import { markdownFormatting } from "./markdownFormatting";
import type { TextDocument } from "./TextDocument";

const highlight = StateEffect.define<DecorationSet>();
const highlights = StateField.define<DecorationSet>({
	create: () => Decoration.none,
	update(value, transaction) {
		for (const effect of transaction.effects)
			if (effect.is(highlight)) return effect.value;
		return value.map(transaction.changes);
	},
	provide: field => EditorView.decorations.from(field),
});

export class SourceBody {
	readonly view: EditorView;
	private syncing = false;

	constructor(parent: HTMLElement, private readonly note: TextDocument, manager: EditorManager,
		changed: () => void, selected: (text: string) => void,
		position: (value: string) => void, run: (action: () => Promise<unknown>) => void) {
		const insert = (files: FileList | undefined, position?: number) => {
			if (!files?.length) return false;
			run(() => manager.insertImages(note, Array.from(files), position));
			return true;
		};
		function updatePosition(view: EditorView) {
			const { doc, selection } = view.state;
			const head = selection.main.head;
			const line = doc.lineAt(head);
			position("Ln " + line.number + ", Col " + (head - line.from + 1));
		}
		this.view = new EditorView({
			parent,
			doc: note.editorText,
			extensions: [
				EditorView.lineWrapping,
				highlights,
				EditorView.contentAttributes.of({ "aria-label": note.name, "data-source": "true", spellcheck: "false" }),
				EditorView.theme({
					"&": { height: "100%" },
					"&.cm-focused": { outline: "none" },
					".cm-scroller": { overflow: "auto", font: note.editor === "Markdown Editor"
						? "var(--writing-font)" : "14px/1.55 var(--code-font)" },
					".cm-content": { padding: "16px 18px", caretColor: "var(--text)" },
					".cm-gutters": { background: "transparent", border: "none", color: "var(--muted)" },
					".cm-lineNumbers .cm-gutterElement": { minWidth: "42px" },
					".cm-line": { overflowWrap: "anywhere" },
				}, { dark: true }),
				note.editor === "Text Editor"
					? [lineNumbers(), highlightActiveLine(), highlightActiveLineGutter()]
					: imagePreviews(note, manager),
				note.isMarkdown ? markdownFormatting(note.raw) : [],
				EditorView.domEventHandlers({
					paste: event => insert(event.clipboardData?.files),
					dragover(event) {
						if (!event.dataTransfer?.types.includes("Files")) return false;
						event.preventDefault();
						return true;
					},
					drop: (event, view) => insert(event.dataTransfer?.files,
						view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? undefined),
					focus: (_, view) => {
						if (!this.syncing) {
							updatePosition(view);
							this.rememberSelection(view);
							selected(this.value.slice(this.selectionStart, this.selectionEnd));
						}
					},
					scroll: (_, view) => {
						note.scrollTop = view.scrollDOM.scrollTop;
						note.scrollLeft = view.scrollDOM.scrollLeft;
					},
				}),
				EditorView.updateListener.of(update => {
					if (!update.docChanged && !update.selectionSet) return;
					updatePosition(update.view);
					if (this.syncing) return;
					const { from, to } = update.state.selection.main;
					if (update.docChanged) {
						note.edit("body", update.state.doc.toString(), from, to,
							update.transactions.some(transaction => transaction.isUserEvent("input.type")));
						this.rememberSelection(update.view);
						changed();
					} else {
						this.rememberSelection(update.view);
						if (update.startState.doc.lineAt(update.startState.selection.main.from).number !==
							update.state.doc.lineAt(from).number) changed();
					}
					selected(update.state.sliceDoc(from, to));
				}),
			],
		});
		this.restoreSelection(note);
		this.view.scrollDOM.scrollTop = note.scrollTop;
		this.view.scrollDOM.scrollLeft = note.scrollLeft;
	}

	private rememberSelection(view: EditorView) {
		const { anchor, head, from, to } = view.state.selection.main;
		this.note.select({ field: "body", start: from, end: to, backwards: anchor > head });
	}

	restoreSelection(note: TextDocument) {
		const { selectionStart, selectionEnd, selectionBackwards } = note;
		this.setSelectionRange(selectionBackwards ? selectionEnd : selectionStart,
			selectionBackwards ? selectionStart : selectionEnd, note.editorText);
	}

	highlight(matches: Match[], active?: Match) {
		const ranges = matches.filter(match => match.field === "body" && match.end <= this.view.state.doc.length)
			.map(match => Decoration.mark({
				attributes: { style: match === active ? "background:#995522;color:white" : "background:var(--match)" },
			}).range(match.start, match.end));
		this.view.dispatch({ effects: highlight.of(Decoration.set(ranges)) });
		if (active?.field === "body" && active.end <= this.view.state.doc.length)
			this.view.dispatch({ effects: EditorView.scrollIntoView(active.start, { y: "center" }) });
	}

	get value() { return this.view.state.doc.toString(); }
	get selectionStart() { return this.view.state.selection.main.from; }
	get selectionEnd() { return this.view.state.selection.main.to; }
	focus() { this.view.focus(); }
	select() { this.setSelectionRange(0, this.value.length); }

	setRangeText(insert: string, from: number, to: number) {
		this.view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length } });
	}

	setSelectionRange(anchor: number, head: number, value = this.value) {
		this.syncing = true;
		try {
			this.view.dispatch({
				changes: value === this.value ? undefined : { from: 0, to: this.view.state.doc.length, insert: value },
				selection: { anchor: Math.min(anchor, value.length), head: Math.min(head, value.length) },
				scrollIntoView: this.view.hasFocus,
			});
		} finally {
			this.syncing = false;
		}
	}
}
