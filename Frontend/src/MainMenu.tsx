import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Command } from "./commands/Command";
import type { CommandService } from "./commands/CommandService";
import { MenuItems } from "./shared/MenuItems";
import { enabledItems, moveFocus } from "./shared/menuNavigation";
import styles from "./MainMenu.module.css";

type Props = {
	commands: CommandService;
	menus: Record<string, (Command | string)[][]>;
};

export function MainMenu({ commands, menus }: Props) {
	useSyncExternalStore(commands.subscribe, commands.snapshot);
	const [open, setOpen] = useState("");
	const bar = useRef<HTMLElement>(null);

	const initialFocus = useRef<"first" | "last" | null>(null);
	const openedByHover = useRef("");

	useLayoutEffect(() => {
		if (!open) openedByHover.current = "";
		if (!open || !bar.current) return;
		const menu = bar.current.querySelector<HTMLElement>("[role=menu]");
		if (!menu) return;
		const position = () => {
			menu.style.left = "0";
			const overflow = menu.getBoundingClientRect().right - window.innerWidth + 4;
			if (overflow > 0) menu.style.left = -overflow + "px";
		};
		position();
		window.addEventListener("resize", position);
		if (initialFocus.current) {
			const items = enabledItems(bar.current);
			items.at(initialFocus.current === "first" ? 0 : -1)?.focus();
			initialFocus.current = null;
		}
		return () => window.removeEventListener("resize", position);
	}, [open]);

	useEffect(() => {
		if (!open) return;
		function dismiss(event: PointerEvent) {
			if (!bar.current?.contains(event.target as Node)) setOpen("");
		}
		document.addEventListener("pointerdown", dismiss);
		return () => document.removeEventListener("pointerdown", dismiss);
	}, [open]);

	return (
		<nav ref={bar} aria-label="Main menu" className={styles.bar}
			onBlur={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget)) setOpen("");
			}}
			onKeyDown={(event) => {
				const key = event.key;
				const active = document.activeElement as HTMLButtonElement;
				const trigger = event.currentTarget.querySelector<HTMLButtonElement>("[aria-expanded=true]") ?? active;
				if (key === "Escape" && open) {
					event.preventDefault();
					trigger.focus();
					setOpen("");
					return;
				}
				const horizontal = key === "ArrowLeft" || key === "ArrowRight";
				const vertical = key === "ArrowDown" || key === "ArrowUp";
				if (!horizontal && !vertical && key !== "Home" && key !== "End") return;
				event.preventDefault();
				if (!open && vertical) {
					initialFocus.current = key === "ArrowDown" ? "first" : "last";
					setOpen(trigger.textContent ?? "");
					return;
				}
				const across = horizontal || !open;
				const targets = across
					? Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("[aria-expanded]"))
					: enabledItems(event.currentTarget);
				const next = moveFocus(targets, across ? trigger : active, key);
				if (horizontal && open && next) {
					initialFocus.current = "first";
					setOpen(next.textContent ?? "");
				}
			}}>
			{Object.entries(menus).map(([label, groups]) => (
				<div key={label} className={styles.group}>
					<button aria-haspopup="menu" aria-expanded={open === label}
						onPointerEnter={event => {
							if (open && open !== label && event.pointerType === "mouse") {
								openedByHover.current = label;
								event.currentTarget.focus();
								setOpen(label);
							}
						}}
						onClick={event => {
							if (!event.detail || openedByHover.current !== label)
								setOpen(open === label ? "" : label);
							openedByHover.current = "";
						}}>{label}</button>
					{open === label && (
						<div className={styles.menu} role="menu" aria-label={label}>
							<MenuItems groups={groups} commands={commands} close={() => setOpen("")} />
						</div>
					)}
				</div>
			))}
		</nav>
	);
}
