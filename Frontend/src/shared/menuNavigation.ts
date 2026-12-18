export function enabledItems(menu: HTMLElement) {
	return Array.from(menu.querySelectorAll<HTMLButtonElement>("[role=menuitem]:enabled"));
}

export function moveFocus(items: HTMLButtonElement[], active: Element | null, key: string) {
	if (!items.length) return;
	const index = items.findIndex(item => item === active);
	const backwards = key === "ArrowLeft" || key === "ArrowUp";
	const next = key === "Home" ? items[0] : key === "End" ? items[items.length - 1]
		: backwards ? items.at(index <= 0 ? -1 : index - 1)! : items[(index + 1) % items.length];
	next.focus();
	return next;
}
