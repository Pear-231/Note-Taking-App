import { type RefObject, useState, useSyncExternalStore } from "react";
import type { EditorManager } from "../editors/EditorManager";
import { MarkdownSource } from "../editors/MarkdownSource";
import { SearchInput } from "./SearchInput";
import { defaults, type Match, SearchQuery } from "./SearchQuery";
import { useFolderEntries } from "./useFolderEntries";
import styles from "./Search.module.css";

type Props = {
	manager: EditorManager;
	root?: string;
	revision: number;
	parents: string[] | null;
	input: RefObject<HTMLInputElement | null>;
	visible: boolean;
};

function snippet(text: string, match: Match) {
	const start = match.start === 0 ? 0 : Math.max(text.lastIndexOf("\n", match.start - 1) + 1, match.start - 45);
	const newline = text.indexOf("\n", match.end);
	const end = Math.min(newline < 0 ? text.length : newline, match.end + 65);
	return <>{text.slice(start, match.start)}<mark>{text.slice(match.start, match.end)}</mark>{text.slice(match.end, end)}</>;
}

export function SearchPanel({ manager, root, revision, parents, input, visible }: Props) {
	const [options, setOptions] = useState(defaults);
	useSyncExternalStore(manager.subscribe, manager.snapshot);
	const response = useFolderEntries(visible && options.text ? root : undefined, revision, parents, options.text);
	const query = new SearchQuery(options);
	const results = response?.data?.entries.flatMap(entry => {
		const draft = manager.documents.find(note => note.id === entry.id && note.loaded);
		const source = draft ?? new MarkdownSource(entry.text ?? "", /\.md$/i.test(entry.name));
		const matches = query.inDocument(source);
		const name = query.matches(entry.name)[0];
		if (!name && !matches.length) return [];
		return [<section key={entry.id}>
			<button data-result title={entry.relative} onClick={() => manager.open(entry.id, entry.name)}>
				<strong>{name ? snippet(entry.name, name) : entry.name}</strong>
				<small>{entry.relative}</small>
			</button>
			{matches.map(match => <button key={match.field + match.start} data-result data-match
				aria-label={match.field === "title" ? "Title " + source.title : undefined}
				onClick={() => manager.open(entry.id, entry.name, match)}>
				{match.field === "title" && <small>Title </small>}
				{snippet(source[match.field]!, match)}
			</button>)}
		</section>];
	});
	return <div hidden={!visible} className={styles.results} onKeyDown={event => {
		const rows = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("[data-result]"));
		if (event.key === "Escape") {
			input.current?.select();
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
		<SearchInput input={input} label="Search notes" options={options} change={setOptions} />
		{!root ? <p>Open a folder to search notes.</p> : options.text && <>
			<p role="status">{response?.error ?? (results ? results.length ? `${results.length} matching file${results.length === 1 ? "" : "s"}` : "No matches" : "Searching…")}</p>
			{!!response?.data?.skipped && <p>Some files or folders could not be read.</p>}
			{results}
		</>}
	</div>;
}
