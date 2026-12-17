import { type ChangeEvent, useLayoutEffect, useRef, useState } from "react";
import { Command } from "../commands/Command";
import type { CommandService } from "../commands/CommandService";
import type { Field, TextDocument } from "./TextDocument";
import styles from "./EditorArea.module.css";

type Props = {
	document: TextDocument;
	commands?: CommandService;
	changed: () => void;
	run: (action: () => Promise<unknown>) => void;
};

type Control = HTMLInputElement | HTMLTextAreaElement;

export function SourceEditor({ document, commands, changed, run }: Props) {
	const title = useRef<HTMLInputElement>(null);
	const body = useRef<HTMLTextAreaElement>(null);
	const [selection, setSelection] = useState("");
	const [focused, setFocused] = useState(false);
	const restore = useRef(false);

	function select(field: Field, element: Control) {
		const start = element.selectionStart ?? 0;
		const end = element.selectionEnd ?? start;
		document.select({ field, start, end });
		setSelection(element.value.slice(start, end));
	}

	function applyHistory(redo: boolean) {
		if (redo ? !document.canRedo : !document.canUndo) return;
		if (redo) document.redo();
		else document.undo();
		restore.current = true;
		changed();
	}

	useLayoutEffect(() => {
		if (!restore.current) return;
		restore.current = false;
		const isTitle = document.field === "title";
		const element = isTitle ? title.current : body.current;
		if (!element) return;
		const start = isTitle ? document.titleStart : document.selectionStart;
		const end = isTitle ? document.titleEnd : document.selectionEnd;
		element.focus();
		element.setSelectionRange(start, end);
		document.select({ field: isTitle ? "title" : "body", start, end });
	});

	useLayoutEffect(() => {
		const controls = [title.current, body.current];
		function beforeInput(event: Event) {
			const type = (event as InputEvent).inputType;
			if (type !== "historyUndo" && type !== "historyRedo") return;
			event.preventDefault();
			applyHistory(type === "historyRedo");
		}
		for (const element of controls) element?.addEventListener("beforeinput", beforeInput);
		return () => {
			for (const element of controls) element?.removeEventListener("beforeinput", beforeInput);
		};
	});

	function current() {
		return document.field === "title" ? title.current : body.current;
	}

	async function replace(cut: boolean) {
		const element = current();
		if (!element) return;
		const value = element.value;
		const start = element.selectionStart ?? 0;
		const end = element.selectionEnd ?? start;
		const text = cut ? "" : await navigator.clipboard.readText();
		if (cut) await navigator.clipboard.writeText(value.slice(start, end));
		if (current() !== element || element.value !== value ||
			element.selectionStart !== start || element.selectionEnd !== end) return;
		element.focus();
		element.setRangeText(text, start, end, "end");
		document.edit(document.field, element.value, element.selectionStart ?? 0, element.selectionEnd ?? 0);
		setSelection("");
		changed();
	}

	useLayoutEffect(() => commands?.registerEditor([
		new Command("Undo", () => applyHistory(false), !document.canUndo, "Ctrl+Z"),
		new Command("Redo", () => applyHistory(true), !document.canRedo, "Ctrl+Y"),
		new Command("Select All", () => {
			const element = current();
			element?.focus();
			element?.select();
			if (element) select(document.field, element);
		}, false, "Ctrl+A"),
		...(focused ? [
			new Command("Cut", () => run(() => replace(true)), !selection, "Ctrl+X"),
			new Command("Copy", () => run(() => navigator.clipboard.writeText(selection)), !selection, "Ctrl+C"),
			new Command("Paste", () => run(() => replace(false)), false, "Ctrl+V"),
		] : []),
	]));

	useLayoutEffect(() => {
		function focus(event: FocusEvent) {
			const target = event.target;
			if (target instanceof HTMLElement && target.closest("nav")) return;
			setFocused(target === title.current || target === body.current);
		}
		window.document.addEventListener("focusin", focus);
		return () => window.document.removeEventListener("focusin", focus);
	}, []);

	useLayoutEffect(() => {
		const element = body.current!;
		element.setSelectionRange(document.selectionStart, document.selectionEnd);
		element.scrollTop = document.scrollTop;
		element.scrollLeft = document.scrollLeft;
		title.current?.setSelectionRange(document.titleStart, document.titleEnd);
	}, [document]);

	function control(field: Field) {
		return {
			"data-source": true,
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
				const key = event.key.toLowerCase();
				if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === "z" || key === "y")) {
					event.preventDefault();
					const redo = key === "y" || event.shiftKey;
					if (commands) commands.run(redo ? "Redo" : "Undo");
					else applyHistory(redo);
					return;
				}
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
