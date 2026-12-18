import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { Command } from "../commands/Command";
import { MenuItems } from "./MenuItems";
import { enabledItems, moveFocus } from "./menuNavigation";
import styles from "./ContextMenu.module.css";

type Props = {
	label?: string;
	x: number;
	y: number;
	close: () => void;
	actions: Command[][];
};

export function ContextMenu({ label = "Explorer actions", x, y, close, actions }: Props) {
	const menu = useRef<HTMLDivElement>(null);
	const previous = useRef<Element | null>(null);

	useLayoutEffect(() => {
		const element = menu.current!;
		const position = () => {
			element.style.left = Math.max(4, Math.min(x, window.innerWidth - element.offsetWidth - 4)) + "px";
			element.style.top = Math.max(4, Math.min(y, window.innerHeight - element.offsetHeight - 4)) + "px";
		};
		position();
		window.addEventListener("resize", position);
		if (!element.contains(document.activeElement)) previous.current = document.activeElement;
		(enabledItems(element)[0] ?? element).focus();
		return () => window.removeEventListener("resize", position);
	}, [x, y]);

	return createPortal(
		<div ref={menu} className={styles.menu} role="menu" aria-label={label} tabIndex={-1}
			onContextMenu={event => event.preventDefault()}
			onMouseDown={event => { if (!(event.target as Element).closest("button:enabled")) event.preventDefault(); }}
			onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}
			onKeyDown={event => {
				if (event.key === "Escape") {
					event.preventDefault();
					close();
					if (previous.current instanceof HTMLElement) previous.current.focus({ preventScroll: true });
					return;
				}
				if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
				event.preventDefault();
				moveFocus(enabledItems(event.currentTarget), document.activeElement, event.key);
			}}>
			<MenuItems groups={actions} close={close} />
		</div>,
		document.body,
	);
}
