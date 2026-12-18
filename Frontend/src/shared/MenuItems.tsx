import { Fragment } from "react";
import type { Command } from "../commands/Command";
import type { CommandService } from "../commands/CommandService";
import styles from "./Menu.module.css";

type Props = {
	groups: (Command | string)[][];
	commands?: CommandService;
	close: () => void;
};

export function MenuItems({ groups, commands, close }: Props) {
	return groups.filter(group => group.length).map((group, index) => (
		<Fragment key={index}>
			{index > 0 && <div role="separator" />}
			{group.map(item => {
				const action = typeof item === "string" ? commands?.get(item) : item;
				const name = typeof item === "string" ? item : item.label;
				return (
					<Fragment key={name}>
						{action?.heading && <div className={styles.heading}>{action.heading}</div>}
						<button role="menuitem" disabled={!action || action.disabled}
							title={name} onClick={() => {
								close();
								action?.run();
							}}>
							<span>{name}</span>
							{action?.shortcut && <kbd aria-hidden="true">{action.shortcut}</kbd>}
						</button>
					</Fragment>
				);
			})}
		</Fragment>
	));
}
