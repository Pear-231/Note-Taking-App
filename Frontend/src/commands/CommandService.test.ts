// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { Command } from "./Command";
import { CommandService } from "./CommandService";

it("runs only enabled commands and ignores obsolete registrations", () => {
	const service = new CommandService();
	const run = vi.fn();
	const remove = service.register([new Command("Rename", run, true)]);
	service.run("Rename");
	expect(run).not.toHaveBeenCalled();
	const clear = service.register([new Command("Rename", run)]);
	remove();
	service.run("Rename");
	clear();
	service.run("Rename");
	expect(run).toHaveBeenCalledTimes(1);
});

it("reserves explorer shortcuts for a focused row and ignores repeats and text fields", () => {
	const service = new CommandService();
	const run = vi.fn();
	service.register([new Command("Delete", run, false, "Delete")], "[role=treeitem]");
	const row = document.createElement("button");
	row.setAttribute("role", "treeitem");
	for (const target of [row, document.createElement("input"), document.createElement("textarea")]) {
		target.addEventListener("keydown", event => { if (event instanceof KeyboardEvent) service.handleShortcut(event); });
		for (const repeat of [false, true]) {
			const event = new KeyboardEvent("keydown", { key: "Delete", cancelable: true, repeat });
			target.dispatchEvent(event);
			expect(event.defaultPrevented).toBe(target === row && !repeat);
		}
	}
	expect(run).toHaveBeenCalledTimes(1);
});
