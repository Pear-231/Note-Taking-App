import { spawn } from "node:child_process";
import { cp, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { createServer } from "vite";

const root = join(import.meta.dirname, "..");
const directory = await mkdtemp(join(tmpdir(), "NotesDemo-"));
const notes = join(directory, "Demo Notes");
await cp(join(root, "Demo Notes"), notes, { recursive: true });
await writeFile(join(directory, "folders.json"), JSON.stringify({ LastOpen: notes, Paths: [notes] }));
console.log("Temporary notes", notes);

const backend = spawn("dotnet", [
	"run", "--project", join(root, "Backend"), "--no-launch-profile", "--urls", "http://127.0.0.1:0",
], {
	env: { ...process.env, ASPNETCORE_ENVIRONMENT: "Development", DemoDirectory: directory },
	stdio: ["ignore", "pipe", "inherit"],
});

let server;
function stop() {
	backend.kill();
	void server?.close();
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
backend.once("exit", code => {
	process.exitCode = code ?? 0;
	void server?.close();
});

try {
	for await (const line of createInterface({ input: backend.stdout })) {
		console.log(line);
		const target = line.match(/Now listening on: (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
		if (!target || server) continue;

		const response = await fetch(target + "/api/filesystem");
		if (!response.ok || (await response.json())?.path !== notes)
			throw new Error("The demo folder did not open.");

		server = await createServer({
			root: import.meta.dirname,
			server: { port: 5174, open: true, proxy: { "/api": { target, changeOrigin: true, ws: true } } },
		});
		await server.listen();
		server.printUrls();
	}
} finally {
	stop();
}
