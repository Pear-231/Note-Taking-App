import { type RefObject, useState, useSyncExternalStore } from "react";
import type { EditorManager } from "../editors/EditorManager";
import { MarkdownSource } from "../editors/MarkdownSource";
import { SearchInput } from "./SearchInput";
import { defaults, type Match, SearchQuery } from "./SearchQuery";
import { useFolderEntries } from "./useFolderEntries";
import styles from "./Search.module.css";

type Props = {
	manager: EditorManager;
	onOpen: EditorManager["open"];
	root: string;
	revision: number;
	parents: string[] | null;
	input: RefObject<HTMLInputElement | null>;
	text: string;
	change: (value: string) => void;
	contents: boolean;
	setContents: (value: boolean) => void;
};

function snippet(text: string, match: Match) {
	const start = match.start === 0 ? 0 : Math.max(text.lastIndexOf("\n", match.start - 1) + 1, match.start - 45);
	const newline = text.indexOf("\n", match.end);
	const end = Math.min(newline < 0 ? text.length : newline, match.end + 65);
	return <>{text.slice(start, match.start)}<mark>{text.slice(match.start, match.end)}</mark>{text.slice(match.end, end)}</>;
}

export function ExplorerSearch({ manager, onOpen, root, revision, parents, input, text, change, contents, setContents }: Props) {
	const [flags, setFlags] = useState(defaults);
	const options = { ...flags, text };
	useSyncExternalStore(manager.subscribe, manager.snapshot);
	const response = useFolderEntries(contents && text ? root : undefined, revision, parents, options.text);
	const query = new SearchQuery(options);
	const results = response?.data?.entries.flatMap(entry => {
		const draft = manager.documents.find(note => note.id === entry.id && note.loaded);
		const source = draft ?? new MarkdownSource(entry.text ?? "", /\.md$/i.test(entry.name));
		const matches = query.inDocument(source);
		const name = query.matches(entry.name)[0];
		if (!name && !matches.length) return [];
		return [<section key={entry.id}>
			<button data-result title={entry.relative} onClick={() => onOpen(entry.id, entry.name)}>
				<strong>{name ? snippet(entry.name, name) : entry.name}</strong>
				<small>{entry.relative}</small>
			</button>
			{matches.map(match => <button key={match.field + match.start} data-result data-match
				aria-label={match.field === "title" ? "Title " + source.title : undefined}
				onClick={() => onOpen(entry.id, entry.name, match)}>
				{match.field === "title" && <small>Title </small>}
				{snippet(source[match.field]!, match)}
			</button>)}
		</section>];
	});
	return <div className={styles.results} onKeyDown={event => {
		if (event.target instanceof HTMLSelectElement) return;
		const rows = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("[data-result]"));
		if (event.key === "Escape") {
			event.preventDefault();
			change("");
			setContents(false);
			input.current?.focus();
			return;
		}
		if (event.target instanceof HTMLButtonElement && !event.target.hasAttribute("data-result")) return;
		if (!contents && event.target === input.current && ["Enter", "ArrowDown"].includes(event.key)) {
			event.preventDefault();
			const rows = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("[role=treeitem]");
			const first = rows && Array.from(rows).find(row => !text || row.querySelector("mark"));
			first?.focus();
			if (event.key === "Enter") first?.click();
			return;
		}
		if (event.key === "Enter" && event.target === input.current) {
			event.preventDefault();
			(rows[0]?.parentElement?.querySelector<HTMLButtonElement>("[data-match]") ?? rows[0])?.click();
			return;
		}
		if (!rows.length || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
		event.preventDefault();
		const index = rows.indexOf(event.target as HTMLButtonElement);
		if (index === 0 && event.key === "ArrowUp") input.current?.focus();
		else rows[index < 0 ? 0 : (index + (event.key === "ArrowDown" ? 1 : -1)) % rows.length].focus();
	}}>
		<div className={styles.explorer}>
			<SearchInput input={input} label={contents ? "Search notes" : "Filter files and folders"}
				placeholder={contents ? "Search notes" : "Search Explorer (Ctrl+;)"} showOptions={contents} options={options}
				change={value => { change(value.text); setFlags(value); }} />
			{text && <button type="button" className={styles.clear} aria-label="Clear search" title="Clear search"
				onClick={() => {
					change("");
					input.current?.focus();
				}}>
				<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" stroke="currentColor">
					<path d="M4 4l8 8m0-8-8 8" />
				</svg>
			</button>}
			<div className={styles.scope}>
				<svg width="32" height="16" viewBox="0 0 32 16" fill="none" stroke="currentColor" aria-hidden="true">
					<circle cx="6" cy="6" r="4.5" /><path d="M9 9l5 5M21 6l4 4 4-4" />
				</svg>
				<select aria-label="Search scope" title="Search scope" value={contents ? "notes" : "names"}
					onChange={event => {
						setContents(event.target.value === "notes");
						input.current?.focus();
					}}>
					<option value="names">File and folder names</option>
					<option value="notes">Notes and their contents</option>
				</select>
			</div>
		</div>
		{contents && text && <>
			<p role="status">{response?.error ?? (results ? results.length ? `${results.length} matching file${results.length === 1 ? "" : "s"}` : "No matches" : "Searching…")}</p>
			{!!response?.data?.skipped && <p>Some files or folders could not be read.</p>}
			{results}
		</>}
	</div>;
}
