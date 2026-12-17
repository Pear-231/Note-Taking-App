import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Command } from "./commands/Command";
import type { CommandService } from "./commands/CommandService";
import styles from "./MainMenu.module.css";

type Props = {
	commands: CommandService;
	menus: Record<string, (Command | string)[]>;
};

export function MainMenu({ commands, menus }: Props) {
	useSyncExternalStore(commands.subscribe, commands.snapshot);
	const [open, setOpen] = useState("");
	const bar = useRef<HTMLElement>(null);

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
				const active = document.activeElement;
				const trigger = bar.current?.querySelector<HTMLButtonElement>("[aria-expanded=true]");
				if (event.key === "Escape") {
					trigger?.focus();
					setOpen("");
				}
				if (!["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
				event.preventDefault();
				const horizontal = event.key === "ArrowLeft" || event.key === "ArrowRight";
				const targets = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>(
					horizontal ? "[aria-expanded]" : "[role=menuitem]:enabled"
				));
				const index = targets.indexOf((horizontal && trigger ? trigger : active) as HTMLButtonElement);
				const step = event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 1;
				const next = targets[index < 0 ? (step < 0 ? targets.length - 1 : 0) : (index + step + targets.length) % targets.length];
				next?.focus();
				if (horizontal && open && next) setOpen(next.textContent ?? "");
				if (!horizontal && !open && active instanceof HTMLButtonElement) active.click();
			}}>
			{Object.entries(menus).map(([label, actions]) => (
				<div key={label} className={styles.group}>
					<button aria-haspopup="menu" aria-expanded={open === label}
						onClick={() => setOpen(open === label ? "" : label)}>{label}</button>
					{open === label && (
						<div className={styles.menu} role="menu" aria-label={label}>
							{actions.map(item => typeof item === "string"
								? commands.get(item) ?? new Command(item, () => {}, true)
								: item).map((action) => (
								<Fragment key={action.label}>
								{action.heading && <div className={styles.heading}>{action.heading}</div>}
								<button role="menuitem" disabled={action.disabled}
									title={action.label} onClick={() => {
										setOpen("");
										action.run();
									}}>{action.label}</button>
								</Fragment>
							))}
						</div>
					)}
				</div>
			))}
		</nav>
	);
}
