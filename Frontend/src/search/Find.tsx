import { type RefObject, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Command } from "../commands/Command";
import type { CommandService } from "../commands/CommandService";
import type { SourceBody } from "../editors/SourceBody";
import type { TextDocument } from "../editors/TextDocument";
import { SearchInput } from "./SearchInput";
import { defaults, type Match, SearchQuery } from "./SearchQuery";
import styles from "./Search.module.css";

type Props = {
	note: TextDocument;
	commands?: CommandService;
	body: RefObject<SourceBody | null>;
	title: RefObject<HTMLInputElement | null>;
};

export function Find({ note, commands, body, title }: Props) {
	const input = useRef<HTMLInputElement>(null);
	const [open, setOpen] = useState(false);
	const [options, setOptions] = useState(defaults);
	const [index, setIndex] = useState(0);
	const text = note.editorText;
	const heading = note.editorTitle;
	const matches = useMemo(() => open ? new SearchQuery(options).inDocument({ title: heading, body: text }) : [],
		[options, open, text, heading]);
	const current = Math.min(index, Math.max(0, matches.length - 1));
	const active = matches[current];

	useLayoutEffect(() => commands?.register([new Command("Find", () => {
		setOpen(true);
		input.current?.select();
	}, false, "Ctrl+F")]), [commands]);

	useLayoutEffect(() => {
		if (!open) return;
		const source = body.current;
		source?.highlight(matches, active);
		if (active?.field === "title") title.current?.setSelectionRange(active.start, active.end);
		return () => source?.highlight([]);
	}, [open, active, matches, body, title]);

	function close(match?: Match) {
		setOpen(false);
		const target = (match?.field ?? note.field) === "title" ? title.current : body.current;
		target?.focus();
		if (match) {
			target?.setSelectionRange(match.start, match.end);
			note.select(match);
		}
	}

	function move(step: number) {
		if (matches.length) setIndex((current + step + matches.length) % matches.length);
	}

	useLayoutEffect(() => {
		if (open) input.current?.select();
	}, [open]);

	if (!open) return null;
	return <div className={styles.find} role="search" aria-label="Find in document" onKeyDown={event => {
		if (event.key === "Escape") close(active);
		if (event.key === "Enter" && event.target === input.current) {
			event.preventDefault();
			move(event.shiftKey ? -1 : 1);
		}
	}}>
		<SearchInput input={input} label="Find" options={options} change={value => { setOptions(value); setIndex(0); }} />
		<span aria-live="polite">{matches.length ? current + 1 : 0} of {matches.length}</span>
		<button aria-label="Previous match" disabled={!active} onClick={() => move(-1)}>↑</button>
		<button aria-label="Next match" disabled={!active} onClick={() => move(1)}>↓</button>
		<button aria-label="Close Find" onClick={() => close(active)}>×</button>
	</div>;
}
