import { type ReactNode, useState } from "react";
import styles from "./ExplorerPanel.module.css";

type Props = {
	visible: boolean;
	children: ReactNode;
	availableWidth?: number;
	overlay?: boolean;
};

const defaultWidth = 280;
const minimumWidth = 180;
const maximumWidth = 720;
const storageKey = "notes.explorerWidth";

function savedWidth() {
	try {
		const value = Number(localStorage.getItem(storageKey));
		if (Number.isInteger(value) && value >= minimumWidth && value <= maximumWidth) return value;
	} catch { /* Storage may be unavailable. */ }
	return defaultWidth;
}

export function ExplorerPanel({ visible, children, availableWidth = window.innerWidth, overlay = false }: Props) {
	const [preferredWidth, setPreferredWidth] = useState(savedWidth);
	const limit = Math.max(minimumWidth, Math.min(maximumWidth, availableWidth));
	const width = Math.min(preferredWidth, limit);

	function resize(value: number) {
		const next = Math.max(minimumWidth, Math.min(limit, Math.round(value)));
		setPreferredWidth(next);
		try { localStorage.setItem(storageKey, String(next)); } catch { /* Keep the session preference. */ }
	}

	return (
		<aside hidden={!visible} style={{ width }} data-overlay={overlay} className={styles.panel} aria-label="File Explorer">
			<h2>Explorer</h2>
			<div className={styles.contents}>{children}</div>
			<div role="separator" aria-label="Explorer width" aria-orientation="vertical"
				aria-valuenow={width} aria-valuemin={minimumWidth} aria-valuemax={limit} tabIndex={0}
				title="Drag to resize, double-click to reset" className={styles.divider}
				onPointerDown={event => {
					if (event.button === 0) event.currentTarget.setPointerCapture(event.pointerId);
				}}
				onPointerMove={event => {
					if (event.currentTarget.hasPointerCapture(event.pointerId)) resize(event.clientX);
				}}
				onDoubleClick={() => resize(defaultWidth)}
				onKeyDown={event => {
					switch (event.key) {
						case "ArrowLeft": resize(width - 16); break;
						case "ArrowRight": resize(width + 16); break;
						case "Home": resize(minimumWidth); break;
						case "End": resize(limit); break;
						default: return;
					}
					event.preventDefault();
				}} />
		</aside>
	);
}
