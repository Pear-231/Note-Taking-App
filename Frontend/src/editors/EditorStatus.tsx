import { useMemo } from "react";
import type { TextDocument } from "./TextDocument";
import styles from "./EditorArea.module.css";

export function EditorStatus({ note, position }: { note: TextDocument; position?: string }) {
	const words = useMemo(() => note.body.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0, [note.body]);
	return (
		<footer className={styles.status} aria-label="Editor status">
			{position && <span>{position}</span>}
			<span>{words.toLocaleString("en-GB")} {words === 1 ? "word" : "words"}</span>
			<span>{note.editor}</span>
		</footer>
	);
}
