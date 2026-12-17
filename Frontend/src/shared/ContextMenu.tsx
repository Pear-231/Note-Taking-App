import { useLayoutEffect, useRef } from "react";
import styles from "./ContextMenu.module.css";

export type MenuAction = { label: string; run: () => void; disabled?: boolean };

type Props = {
	label?: string;
	x: number;
	y: number;
	close: () => void;
	actions: MenuAction[];
};

export function ContextMenu({ label = "Explorer actions", x, y, close, actions }: Props) {
	const menu = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const element = menu.current!;
		element.style.left = Math.max(0, Math.min(x, window.innerWidth - element.offsetWidth)) + "px";
		element.style.top = Math.max(0, Math.min(y, window.innerHeight - element.offsetHeight)) + "px";
		element.querySelector<HTMLButtonElement>("button:enabled")?.focus();
	}, [x, y]);

	return (
		<div ref={menu} className={styles.menu} role="menu" aria-label={label}
			onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}
			onKeyDown={event => {
				if (event.key === "Escape") close();
				if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
				event.preventDefault();
				const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled"));
				const index = items.indexOf(event.target as HTMLButtonElement);
				items[(index + items.length + (event.key === "ArrowDown" ? 1 : -1)) % items.length]?.focus();
			}}>
			{actions.map(action => (
				<button key={action.label} role="menuitem" disabled={action.disabled}
					onClick={() => { close(); action.run(); }}>{action.label}</button>
			))}
		</div>
	);
}
