import { useEffect, useRef, useSyncExternalStore } from "react";
import type { EditorManager } from "./EditorManager";
import type { TextDocument } from "./TextDocument";
import styles from "./EditorArea.module.css";

function TextView({ document }: { document: TextDocument }) {
	const input = useRef<HTMLTextAreaElement>(null);

	useEffect(() => {
		const element = input.current!;
		element.setSelectionRange(document.selectionStart, document.selectionEnd);
		element.scrollTop = document.scrollTop;
		element.scrollLeft = document.scrollLeft;
	}, [document, document.text]);

	return (
		<textarea ref={input} readOnly spellCheck={false} aria-label={document.name} value={document.text}
			onSelect={event => document.rememberView(event.currentTarget)}
			onScroll={event => document.rememberView(event.currentTarget)} />
	);
}

export function EditorArea({ manager }: { manager: EditorManager }) {
	useSyncExternalStore(manager.subscribe, manager.snapshot);
	const active = manager.active;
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
						onMouseDown={event => { if (event.button === 1) event.preventDefault(); }}
						onAuxClick={event => {
							if (event.button === 1) manager.close(tab);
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
									manager.close(tab);
									requestAnimationFrame(() => strip.current?.querySelector<HTMLButtonElement>("[aria-selected=true]")?.focus());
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
						<button aria-label={`Close ${tab.name}`} title="Close" onClick={() => manager.close(tab)}>×</button>
					</div>
				))}
			</div>
			{active.error && <p role="alert">{active.error} <button onClick={() => manager.reload(active)}>Retry</button></p>}
			{active.loading && <p role="status">Loading…</p>}
			<TextView key={active.id} document={active} />
		</section>
	);
}
