import { type EditorState, type Range, StateEffect, StateField } from "@codemirror/state";
import { Decoration, EditorView } from "@codemirror/view";
import { GFM, parser } from "@lezer/markdown";

const focus = StateEffect.define<boolean>();
const markdown = parser.configure(GFM);

export function markdownFormatting(raw: boolean) {
	function format(state: EditorState, focused: boolean, tree = markdown.parse(state.doc.toString())) {
		const { doc } = state;
		const selection = state.selection.main;
		const start = doc.lineAt(selection.from).from;
		const end = doc.lineAt(selection.to).to;
		const ranges: Range<Decoration>[] = [];
		tree.iterate({ enter(node) {
			const { from, to, name } = node;
			if (from === to) return;
			const editing = focused && from <= end && to >= start;
			const mark = (style: string) => ranges.push(Decoration.mark({ attributes: { style } }).range(from, to));
			const heading = /^(?:ATX|Setext)Heading(\d)$/.exec(name);
			if (raw) {
				if (heading) mark("color:#61b6ff;font-weight:600");
				else if (name === "URL" || name === "InlineCode" || name === "CodeText") mark("color:#ce9178");
				else if (name.endsWith("Mark") || name === "CodeInfo") mark("color:#569cd6");
				else if (name === "StrongEmphasis") mark("font-weight:bold");
				else if (name === "Emphasis") mark("font-style:italic");
				return;
			}
			if (editing && (heading || ["Paragraph", "FencedCode", "Task"].includes(name))) return false;
			if (editing) return;
			if (heading) {
				const level = Number(heading[1]);
				mark("font-size:" + (level === 1 ? 1.65 : level === 2 ? 1.35 : 1.12) + "em;font-weight:600");
			} else if (name === "StrongEmphasis") mark("font-weight:700");
			else if (name === "Strikethrough") mark("text-decoration:line-through");
			else if (name === "TableCell" || name === "TableDelimiter")
				mark("font-family:var(--code-font);" + (name === "TableDelimiter" ? "color:var(--muted)" : ""));
			else if (name === "TaskMarker" || name === "ListMark") mark("color:var(--link)");
			else if (name === "Emphasis") mark("font-style:italic");
			else if (name === "InlineCode" || name === "CodeText")
				mark("font-family:var(--code-font);background:var(--border);color:#e4b29a");
			else if (name === "Link") mark("color:var(--link);text-decoration:underline");
			else if (name === "Image") return false;
			else if (name === "Blockquote") mark("color:var(--muted);font-style:italic");
			else if (name === "HeaderMark" || name === "EmphasisMark" || name === "CodeMark" || name === "StrikethroughMark" ||
				name === "LinkMark" || name === "CodeInfo" || (name === "URL" && node.node.parent?.name === "Link")) {
				const space = name === "HeaderMark" && doc.sliceString(to, to + 1) === " ";
				ranges.push(Decoration.replace({}).range(from, space ? to + 1 : to));
			}
		} });
		return { tree, focused, start, end, decorations: Decoration.set(ranges, true) };
	}

	const formatting = StateField.define<ReturnType<typeof format>>({
		create: state => format(state, false),
		update(value, transaction) {
			const focused = transaction.effects.find(effect => effect.is(focus))?.value ?? value.focused;
			if (transaction.docChanged) return format(transaction.state, focused);
			if (raw || (!transaction.selection && focused === value.focused)) return value;
			const { from, to } = transaction.newSelection.main;
			if (focused === value.focused && transaction.newDoc.lineAt(from).from === value.start &&
				transaction.newDoc.lineAt(to).to === value.end) return value;
			return format(transaction.state, focused, value.tree);
		},
		provide: field => EditorView.decorations.from(field, value => value.decorations),
	});
	return [formatting, EditorView.focusChangeEffect.of((_, focused) => focus.of(focused))];
}
