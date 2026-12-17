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
