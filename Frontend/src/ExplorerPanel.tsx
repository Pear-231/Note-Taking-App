import { type ReactNode, useState } from "react";
import styles from "./ExplorerPanel.module.css";

type Props = {
	visible: boolean;
	searching?: boolean;
	children: ReactNode;
};

export function ExplorerPanel({ visible, searching, children }: Props) {
	const [width, setWidth] = useState(280);

	function resize(value: number) {
		setWidth(Math.max(180, Math.min(720, window.innerWidth - 140, value)));
	}

	return (
		<aside hidden={!visible} style={{ width }} className={styles.panel} aria-label={searching ? "Search" : "File Explorer"}>
			<h2>{searching ? "Search" : "Explorer"}</h2>
			<div className={styles.contents}>{children}</div>
			<div role="separator" aria-label="Explorer width" aria-orientation="vertical"
				aria-valuenow={width} aria-valuemin={180} aria-valuemax={720} tabIndex={0}
				className={styles.divider}
				onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
				onPointerMove={(event) => {
					if (event.currentTarget.hasPointerCapture(event.pointerId)) resize(event.clientX);
				}}
				onDoubleClick={() => setWidth(280)}
				onKeyDown={(event) => {
					if (event.key === "ArrowLeft") resize(width - 16);
					if (event.key === "ArrowRight") resize(width + 16);
				}} />
		</aside>
	);
}
