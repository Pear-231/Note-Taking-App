import type { Ref } from "react";
import type { Options } from "./SearchQuery";
import styles from "./Search.module.css";

type Props = {
	label: string;
	input: Ref<HTMLInputElement>;
	options: Options;
	change: (value: Options) => void;
};

export function SearchInput({ label, input, options, change }: Props) {
	return <div className={styles.input}>
		<input ref={input} aria-label={label} placeholder={label} value={options.text}
			onChange={event => change({ ...options, text: event.target.value })} />
		<button aria-label="Match Case" title="Match Case" aria-pressed={options.matchCase}
			onClick={() => change({ ...options, matchCase: !options.matchCase })}>Aa</button>
		<button aria-label="Match Whole Word" title="Match Whole Word" aria-pressed={options.wholeWord}
			onClick={() => change({ ...options, wholeWord: !options.wholeWord })}><u>ab</u></button>
	</div>;
}
