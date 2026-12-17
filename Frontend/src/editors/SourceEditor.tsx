import { type ChangeEvent, useLayoutEffect, useRef, useState } from "react";
import { Command } from "../commands/Command";
import type { CommandService } from "../commands/CommandService";
import type { Field, TextDocument } from "./TextDocument";
import styles from "./EditorArea.module.css";

type Props = {
	document: TextDocument;
	commands?: CommandService;
	changed: () => void;
	copy: (text: string) => void;
};

type Control = HTMLInputElement | HTMLTextAreaElement;

export function SourceEditor({ document, commands, changed, copy }: Props) {
	const title = useRef<HTMLInputElement>(null);
	const body = useRef<HTMLTextAreaElement>(null);
	const [selection, setSelection] = useState("");
	useLayoutEffect(() => commands?.register([
		new Command("Copy", () => copy(selection), !selection, "Ctrl+C"),
	]));

	useLayoutEffect(() => {
		const element = body.current!;
		element.setSelectionRange(document.selectionStart, document.selectionEnd);
		element.scrollTop = document.scrollTop;
		element.scrollLeft = document.scrollLeft;
		title.current?.setSelectionRange(document.titleStart, document.titleEnd);
	}, [document]);

	function select(field: Field, element: Control) {
		const start = element.selectionStart ?? 0;
		const end = element.selectionEnd ?? start;
		document.select({ field, start, end });
		setSelection(element.value.slice(start, end));
	}

	function control(field: Field) {
		return {
			onFocus: (event: React.FocusEvent<Control>) => select(field, event.currentTarget),
			onSelect: (event: React.SyntheticEvent<Control>) => select(field, event.currentTarget),
			onChange: (event: ChangeEvent<Control>) => {
				const element = event.currentTarget;
				const input = event.nativeEvent as InputEvent;
				document.edit(field, element.value, element.selectionStart ?? 0, element.selectionEnd ?? 0,
					input.inputType === "insertText" || input.isComposing);
				setSelection("");
				changed();
			},
			onKeyDown: (event: React.KeyboardEvent<Control>) => {
				if (event.nativeEvent.isComposing) return;
				if (field === "title" && event.key === "Enter") {
					event.preventDefault();
					body.current?.focus();
				}
			},
		};
	}

	return (
		<>
			{document.title !== null && <input ref={title} className={styles.noteTitle}
				aria-label="Note title" placeholder="Title" value={document.title} {...control("title")} />}
			<textarea ref={body} spellCheck={false} aria-label={document.name} value={document.body}
				{...control("body")} onScroll={event => document.rememberView(event.currentTarget)} />
		</>
	);
}
