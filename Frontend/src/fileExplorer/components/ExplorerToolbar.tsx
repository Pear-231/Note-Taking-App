import styles from "./ExplorerToolbar.module.css";

type Props = {
	create: (isFolder: boolean) => void;
	collapse: () => void;
};

export function ExplorerToolbar({ create, collapse }: Props) {
	return (
		<div className={styles.toolbar} role="toolbar" aria-label="Explorer actions">
			<button title="New File" aria-label="New File" onClick={() => create(false)}>
				<svg viewBox="0 0 16 16"><path d="M4 6V1h6l3 3v10H9 M10 1v4h3 M1 11h7 M4.5 7.5v7" /></svg>
			</button>
			<button title="New Folder" aria-label="New Folder" onClick={() => create(true)}>
				<svg viewBox="0 0 16 16"><path d="M1 8V3h5l2 2h7v8H9 M1 6h14 M1 12h7 M4.5 8.5v7" /></svg>
			</button>
			<button title="Collapse All" aria-label="Collapse All" onClick={collapse}>
				<svg viewBox="0 0 16 16"><path d="M1 11V1h10 M4 4h10v10H4z M6 9h6" /></svg>
			</button>
		</div>
	);
}
