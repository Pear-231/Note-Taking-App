import { parser } from "@lezer/markdown";
import { useMemo } from "react";
import type { EditorManager } from "./EditorManager";
import type { EditorMode, TextDocument } from "./TextDocument";
import styles from "./EditorArea.module.css";

const modes: EditorMode[] = ["Text Editor", "Markdown Preview", "Markdown Editor"];

function headings(text: string) {
	const list: { level: number; name: string; from: number }[] = [];
	parser.parse(text).iterate({ enter(node) {
		const match = /^(?:ATX|Setext)Heading(\d)$/.exec(node.name);
		if (!match) return;
		const name = text.slice(node.from, node.to).split("\n")[0].replace(/^#+\s*|\s+#+$/g, "");
		list.push({ level: Number(match[1]), name, from: node.from });
	} });
	return list;
}

export function EditorHeader({ note, manager }: { note: TextDocument; manager: EditorManager }) {
	const body = note.isMarkdown ? note.body : "";
	const outline = useMemo(() => headings(body), [body]);
	const position = note.selectionStart - (note.editorText.length - note.body.length);
	const trail: typeof outline = [];
	for (const heading of outline) {
		if (heading.from > position) break;
		while (trail.length && trail[trail.length - 1].level >= heading.level) trail.pop();
		trail.push(heading);
	}
	const path = (note.relative || note.name).split(/[\\/]/).join(" › ");
	return <div className={styles.header}>
		<div className={styles.breadcrumbs} aria-label="Document path">
			{path}{trail.map(heading => <span key={heading.from}> › {heading.name}</span>)}
		</div>
		{note.isMarkdown && <select aria-label="Editor mode" value={note.editor} disabled={note.inserting}
			onChange={event => {
				const [action, mode] = event.target.value.split(":");
				if (action === "default") manager.setDefaultEditor(mode as EditorMode);
				else {
					note.setEditor(action as EditorMode);
					manager.edited(note);
				}
			}}>
			{modes.map(mode => <option key={mode}>{mode}</option>)}
			<optgroup label="Set default for .md">
				{modes.map(mode => <option key={mode} value={"default:" + mode}>
					{manager.markdownEditor === mode ? "✓ " : ""}{mode}
				</option>)}
			</optgroup>
		</select>}
	</div>;
}
