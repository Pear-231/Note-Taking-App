import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Command } from "../commands/Command";
import type { CommandService } from "../commands/CommandService";
import { ContextMenu } from "../shared/ContextMenu";
import type { EditorManager } from "./EditorManager";
import type { TextDocument } from "./TextDocument";
import styles from "./EditorArea.module.css";

type TextViewProps = {
	document: TextDocument;
	commands?: CommandService;
	copy: (text: string) => void;
};

function TextView({ document, commands, copy }: TextViewProps) {
	const [selection, setSelection] = useState("");
	useLayoutEffect(() => commands?.register([
		new Command("Copy", () => copy(selection), !selection, "Ctrl+C"),
	]));
	function select(element: HTMLTextAreaElement) {
		document.rememberView(element);
		setSelection(element.value.slice(element.selectionStart, element.selectionEnd));
	}
	const input = useRef<HTMLTextAreaElement>(null);

	useEffect(() => {
		const element = input.current!;
		element.setSelectionRange(document.selectionStart, document.selectionEnd);
		element.scrollTop = document.scrollTop;
		element.scrollLeft = document.scrollLeft;
	}, [document, document.text]);

	return (
		<textarea ref={input} readOnly spellCheck={false} aria-label={document.name} value={document.text}
			onFocus={event => select(event.currentTarget)}
			onBlur={event => {
				if (!(event.relatedTarget instanceof HTMLElement && event.relatedTarget.closest("nav"))) setSelection("");
			}}
			onSelect={event => select(event.currentTarget)}
			onScroll={event => document.rememberView(event.currentTarget)} />
	);
}

export function EditorArea({ manager, commands }: { manager: EditorManager; commands?: CommandService }) {
	useSyncExternalStore(manager.subscribe, manager.snapshot);
	const active = manager.active;
	const [menu, setMenu] = useState<{ tab: TextDocument; x: number; y: number } | null>(null);
	const [error, setError] = useState("");
	const target = menu?.tab;
	const tabs = manager.documents;
	function close(tab: TextDocument, label = "Close Tab") {
		return new Command(label, () => manager.close(tab), !tabs.includes(tab), "Alt+W");
	}

	const closeAll = new Command("Close All", () => manager.close(...tabs), !tabs.length);
	useLayoutEffect(() => commands?.register(active ? [close(active), closeAll] : []));

	function contextActions(tab: TextDocument) {
		const right = tabs.slice(tabs.indexOf(tab) + 1);
		return [
			close(tab, "Close"),
			new Command("Close Others", () => manager.close(...tabs.filter(other => other !== tab)), tabs.length === 1),
			new Command("Close to the Right", () => manager.close(...right), !right.length),
			closeAll,
			new Command("Copy Path", () => run(() => navigator.clipboard.writeText(tab.path)), !tab.path),
			new Command("Copy Relative Path", () => run(() => navigator.clipboard.writeText(tab.relative)), !tab.relative),
			new Command("Reveal in File Explorer", () => run(() => manager.reveal(tab)), !!tab.error),
		];
	}

	async function run(action: () => Promise<unknown>) {
		try {
			await action();
		} catch {
			setError("Could not complete the file action.");
		}
	}
	const strip = useRef<HTMLDivElement>(null);
	useEffect(() => {
		strip.current?.querySelector("[aria-selected=true]")?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
	}, [active]);

	if (!active) return (
		<section className={styles.empty} aria-label="Editor">
			<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
				<path d="M3 2h18v14l-6 6H3z M15 22v-6h6 M7 8h10 M7 13h6" />
			</svg>
		</section>
	);

	return (
		<section className={styles.editor} aria-label="Editor">
			<div ref={strip} className={styles.strip} role="tablist" aria-label="Open files">
				{manager.documents.map(tab => (
					<div key={tab.id} className={styles.tab} data-active={active === tab}
						onContextMenu={event => {
							event.preventDefault();
							setError("");
							setMenu({ tab, x: event.clientX, y: event.clientY });
						}}
						onMouseDown={event => { if (event.button === 1) event.preventDefault(); }}
						onAuxClick={event => {
							if (event.button === 1) close(tab).run();
						}}>
						<button role="tab" aria-selected={active === tab} title={tab.path || tab.name}
							tabIndex={active === tab ? 0 : -1}
							onKeyDown={event => {
								const tabs = manager.documents;
								const index = tabs.indexOf(tab);
								let next = index;
								if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
								if (event.key === "ArrowLeft") next = (index + tabs.length - 1) % tabs.length;
								if (event.key === "Home") next = 0;
								if (event.key === "End") next = tabs.length - 1;
								if (event.key === "Delete") {
									close(tab).run();
									requestAnimationFrame(() => {
										if (document.activeElement === document.body)
											strip.current?.querySelector<HTMLButtonElement>("[aria-selected=true]")?.focus();
									});
								}
								if (next === index) return;
								event.preventDefault();
								manager.activate(tabs[next]);
								strip.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next].focus();
							}}
							onClick={() => manager.activate(tab)}>
							<span aria-hidden="true">{tab.name.toLowerCase().endsWith(".md") ? "M↓" : "≡"}</span>
							{tab.name}
						</button>
						<button aria-label={`Close ${tab.name}`} title="Close" onClick={close(tab).run}>×</button>
					</div>
				))}
			</div>
			{menu && target && tabs.includes(target) && <ContextMenu label="Tab actions" x={menu.x} y={menu.y}
				close={() => setMenu(null)} actions={contextActions(target)} />}
			{error && <p role="alert">{error} <button onClick={() => setError("")}>Dismiss</button></p>}
			{active.error && <p role="alert">{active.error} <button onClick={() => manager.reload(active)}>Retry</button></p>}
			{active.loading && <p role="status">Loading…</p>}
			<TextView key={active.id} document={active} commands={commands}
				copy={text => run(() => navigator.clipboard.writeText(text))} />
		</section>
	);
}
