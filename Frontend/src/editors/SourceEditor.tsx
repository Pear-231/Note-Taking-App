import { type ChangeEvent, useLayoutEffect, useRef, useState } from "react";
import { Command } from "../commands/Command";
import type { CommandService } from "../commands/CommandService";
import { Find } from "../search/Find";
import type { EditorManager } from "./EditorManager";
import { EditorStatus } from "./EditorStatus";
import { SourceBody } from "./SourceBody";
import type { Field, TextDocument } from "./TextDocument";
import styles from "./EditorArea.module.css";

type Props = {
	document: TextDocument;
	manager: EditorManager;
	commands?: CommandService;
	changed: () => void;
	run: (action: () => Promise<unknown>) => void;
};

type Control = HTMLInputElement | SourceBody;

export function SourceEditor({ document, manager, commands, changed, run }: Props) {
	const title = useRef<HTMLInputElement>(null);
	const host = useRef<HTMLDivElement>(null);
	const body = useRef<SourceBody>(null);
	const [position, setPosition] = useState("Ln 1, Col 1");
	const [selection, setSelection] = useState("");
	const [focused, setFocused] = useState(false);
	const restore = useRef(false);

	function select(field: Field, element: Control) {
		const start = element.selectionStart ?? 0;
		const end = element.selectionEnd ?? start;
		document.select({ field, start, end });
		if (field === "title") setPosition("Title");
		setSelection(element.value.slice(start, end));
	}

	function applyHistory(redo: boolean) {
		if (redo ? !document.canRedo : !document.canUndo) return;
		if (redo) document.redo();
		else document.undo();
		setSelection(document.field === "body" ? document.editorText.slice(document.selectionStart, document.selectionEnd)
			: document.title?.slice(document.titleStart, document.titleEnd) ?? "");
		restore.current = true;
		changed();
	}

	useLayoutEffect(() => {
		const source = body.current;
		source?.view.contentDOM.setAttribute("aria-label", document.name);
		if (source && source.value !== document.editorText) {
			source.setSelectionRange(document.selectionStart, document.selectionEnd, document.editorText);
		}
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
		const controls = [title.current, body.current?.view.contentDOM];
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
		if (!cut && element instanceof SourceBody && document.canInsertImage && navigator.clipboard.read) {
			const items = await navigator.clipboard.read();
			for (const item of items) {
				const format = item.types.find(type => ["image/png", "image/jpeg", "image/gif"].includes(type));
				if (!format) continue;
				const blob = await item.getType(format);
				if (current() !== element || element.value !== value ||
					element.selectionStart !== start || element.selectionEnd !== end) return;
				await manager.insertImages(document, [new File([blob], "Image." + format.slice(6), { type: format })]);
				body.current?.focus();
				return;
			}
		}
		const text = cut ? "" : await navigator.clipboard.readText();
		if (cut) await navigator.clipboard.writeText(value.slice(start, end));
		if (current() !== element || element.value !== value ||
			element.selectionStart !== start || element.selectionEnd !== end) return;
		element.focus();
		if (element instanceof SourceBody) {
			element.setRangeText(text, start, end);
			return;
		}
		element.setRangeText(text, start, end, "end");
		document.edit(document.field, element.value, element.selectionStart ?? 0, element.selectionEnd ?? 0);
		setSelection("");
		changed();
	}

	useLayoutEffect(() => commands?.registerEditor([
		new Command("Image", () => run(async () => {
			await manager.insertImages(document);
			body.current?.focus();
		}), !document.canInsertImage),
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
			setFocused(target === title.current || target === body.current?.view.contentDOM);
		}
		window.document.addEventListener("focusin", focus);
		return () => window.document.removeEventListener("focusin", focus);
	}, []);

	useLayoutEffect(() => {
		const source = new SourceBody(host.current!, document, manager, () => manager.edited(document), setSelection, setPosition, run);
		body.current = source;
		title.current?.setSelectionRange(document.titleStart, document.titleEnd);
		return () => {
			source.view.destroy();
			body.current = null;
		};
	}, [document, manager, run]);

	useLayoutEffect(() => {
		if (!document.location) return;
		queueMicrotask(() => {
			if (!body.current) return;
			const location = document.takeLocation();
			if (!location) return;
			const element = location.field === "title" ? title.current : body.current;
			if (!element || location.end > element.value.length) return;
			element.focus();
			element.setSelectionRange(location.start, location.end);
			document.select(location);
			setSelection(element.value.slice(location.start, location.end));
		});
	});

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
			onKeyDownCapture: (event: React.KeyboardEvent<HTMLElement>) => {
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
			<Find note={document} body={body} title={title} commands={commands} />
			{document.editorTitle !== null && <input ref={title} className={styles.noteTitle}
				aria-label="Note title" placeholder="Title" value={document.editorTitle} {...control("title")} />}
			<div ref={host} className={styles.source} data-writing={document.editor === "Markdown Editor"} onKeyDownCapture={control("body").onKeyDownCapture} />
			<EditorStatus note={document} position={position} />
		</>
	);
}
