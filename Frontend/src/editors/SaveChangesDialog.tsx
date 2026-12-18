import { useLayoutEffect, useRef } from "react";
import type { ClosePrompt } from "./EditorManager";
import styles from "./EditorArea.module.css";

export function SaveChangesDialog({ prompt }: { prompt: ClosePrompt }) {
	const dialog = useRef<HTMLDialogElement>(null);
	useLayoutEffect(() => {
		const element = dialog.current!;
		if (element.showModal) element.showModal();
		else element.open = true;
		return () => element.close?.();
	}, []);

	return (
		<dialog className={styles.dialog} aria-labelledby="save-heading" ref={dialog}
			onCancel={event => {
				event.preventDefault();
				prompt.answer("cancel");
			}}>
			<h2 id="save-heading">{prompt.deleting ? "Save changes before moving to the Recycle Bin?" : "Save changes before closing?"}</h2>
			<ul>{prompt.names.map(name => <li key={name}>{name}</li>)}</ul>
			<footer>
				<button onClick={() => prompt.answer("save")}>{prompt.names.length > 1 ? "Save All" : "Save"}</button>
				<button onClick={() => prompt.answer("discard")}>{prompt.deleting ? "Discard" : "Don't Save"}</button>
				<button onClick={() => prompt.answer("cancel")}>Cancel</button>
			</footer>
		</dialog>
	);
}
