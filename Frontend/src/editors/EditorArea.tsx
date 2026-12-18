import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Command } from "../commands/Command";
import type { CommandService } from "../commands/CommandService";
import { ContextMenu } from "../shared/ContextMenu";
import { FileIcon } from "../shared/FileIcon";
import { EditorHeader } from "./EditorHeader";
import type { EditorManager } from "./EditorManager";
import { EditorStatus } from "./EditorStatus";
import { MarkdownPreview } from "./MarkdownPreview";
import { SaveChangesDialog } from "./SaveChangesDialog";
import { SourceEditor } from "./SourceEditor";
import type { TextDocument } from "./TextDocument";
import styles from "./EditorArea.module.css";

export function EditorArea({ manager, commands }: { manager: EditorManager; commands?: CommandService }) {
	useSyncExternalStore(manager.subscribe, manager.snapshot);
	const active = manager.active;
	const [menu, setMenu] = useState<{ tab: TextDocument; x: number; y: number } | null>(null);
	const [error, setError] = useState("");
	const target = menu?.tab;
	const tabs = manager.documents;
	function close(tab: TextDocument, label = "Close Tab") {
		return new Command(label, () => manager.close(tab), !tabs.includes(tab), tab === active ? "Alt+W" : undefined);
	}

	const closeAll = new Command("Close All", () => manager.close(...tabs), !tabs.length);
	useLayoutEffect(() => commands?.register([
		...(active ? [close(active), closeAll] : []),
		new Command("Save", () => active && manager.save(active), !active?.dirty || active.saving, "Ctrl+S"),
		new Command("Save As", () => active && manager.saveAs(active), !active?.loaded || active.saving, "Ctrl+Shift+S"),
		new Command("Save All", () => manager.saveAll(), !manager.hasChanges || manager.saving),
	]));

	function contextActions(tab: TextDocument) {
		const right = tabs.slice(tabs.indexOf(tab) + 1);
		return [
			[
				close(tab, "Close"),
				new Command("Close Others", () => manager.close(...tabs.filter(other => other !== tab)), tabs.length === 1),
				new Command("Close to the Right", () => manager.close(...right), !right.length),
				closeAll,
			],
			[
				new Command("Copy Path", () => run(() => navigator.clipboard.writeText(tab.path)), !tab.path),
				new Command("Copy Relative Path", () => run(() => navigator.clipboard.writeText(tab.relative)), !tab.relative),
				new Command("Reveal in File Explorer", () => run(() => manager.reveal(tab)), !!tab.error),
			],
		];
	}

	const run = useCallback(async (action: () => Promise<unknown>) => {
		try {
			await action();
		} catch (error) {
			setError(error instanceof Error ? error.message : "Could not complete the file action.");
		}
	}, []);
	const strip = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const row = strip.current;
		const selected = row?.querySelector<HTMLElement>("[data-active=true]");
		if (!row || !selected) return;

		function reveal() {
			selected?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
		}

		function scroll(event: WheelEvent) {
			if (event.ctrlKey || event.shiftKey || event.deltaX || !event.deltaY || !row) return;
			if (row.scrollWidth <= row.clientWidth) return;
			event.preventDefault();
			row.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 22 : 1);
		}

		reveal();
		const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(reveal);
		observer?.observe(row);
		observer?.observe(selected);
		row.addEventListener("wheel", scroll, { passive: false });
		return () => {
			observer?.disconnect();
			row.removeEventListener("wheel", scroll);
		};
	}, [active, tabs.length]);

	const names = new Set<string>();
	const duplicates = new Set<string>();
	for (const tab of tabs) {
		if (names.has(tab.name)) duplicates.add(tab.name);
		names.add(tab.name);
	}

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
						<button role="tab" aria-selected={active === tab} aria-description={tab.dirty ? "Unsaved changes" : undefined}
							title={tab.path || tab.name}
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
							<FileIcon name={tab.name} />
							<span className={styles.filename}>{tab.name}</span>
							{duplicates.has(tab.name) && tab.relative &&
								<span className={styles.parent}>{tab.relative.split(/[\\/]/).slice(0, -1).join("/") || "."}</span>}
						</button>
						<button className={styles.close} aria-label={`Close ${tab.name}`} title="Close" onClick={close(tab).run}>
							{tab.dirty && <span aria-label="Unsaved changes" className={styles.dirty} />}
							<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" stroke="currentColor">
								<path d="M4 4l8 8m0-8-8 8" />
							</svg>
						</button>
					</div>
				))}
			</div>
			{menu && target && tabs.includes(target) && <ContextMenu label="Tab actions" x={menu.x} y={menu.y}
				close={() => setMenu(null)} actions={contextActions(target)} />}
			{error && <p role="alert">{error} <button onClick={() => setError("")}>Dismiss</button></p>}
			{active.error && <p role="alert">{active.error} <button onClick={() => manager.reload(active)}>Retry</button></p>}
			{active.loading && <p role="status">Loading…</p>}
			{active.externalChange && <div className={styles.recovery} role="alert">
				<span>File changed on disk. Your edits are still open.</span>
				{active.conflictRevision && <button disabled={active.saving}
					onClick={() => manager.save(active, active.conflictRevision)}>Overwrite</button>}
				<button disabled={active.saving} onClick={() => manager.reload(active, true)}>Reload from Disk</button>
				<button disabled={active.saving} onClick={() => manager.saveAs(active)}>Save As</button>
			</div>}
			{active.loaded && <>
				<EditorHeader note={active} manager={manager} />
				{active.editor === "Markdown Preview"
					? <>
						<MarkdownPreview key={active.id} note={active} manager={manager} />
						<EditorStatus note={active} />
					</>
					: <SourceEditor manager={manager} key={active.id + active.editor} changed={() => manager.edited(active)}
						document={active} commands={commands} run={run} />}
			</>}
			{active.saveError && <div className={styles.recovery} role="alert">
				<span>Could not save {active.name}. {active.saveError}</span>
				<button disabled={active.saving} onClick={() => active.copyFailed
					? manager.saveAs(active) : manager.save(active)}>Retry Save</button>
				{!active.copyFailed && !active.externalChange &&
					<button disabled={active.saving} onClick={() => manager.saveAs(active)}>Save As</button>}
			</div>}
			{manager.prompt && <SaveChangesDialog prompt={manager.prompt} />}
			{manager.saving && <div className={styles.notice} role="status">Saving…</div>}
		</section>
	);
}
