import { StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import { parser } from "@lezer/markdown";
import type { EditorManager } from "./EditorManager";
import type { TextDocument } from "./TextDocument";

class Preview extends WidgetType {
	constructor(readonly src: string, readonly path: string, readonly repair?: string) { super(); }

	eq(other: Preview) { return this.src === other.src && this.repair === other.repair; }

	toDOM(view: EditorView) {
		const container = document.createElement("div");
		container.style.padding = "6px 4px";
		const image = document.createElement("img");
		image.alt = this.path;
		image.style.cssText = "display:block;max-width:100%;max-height:420px";
		image.onload = () => view.requestMeasure();
		image.onerror = () => {
			container.textContent = "Image unavailable · " + this.path;
			if (this.repair) {
				const button = document.createElement("button");
				button.textContent = "Use " + this.repair;
				button.onclick = () => {
					const replacement = encodeURI(this.repair!).replace(/[?#()]/g,
						char => "%" + char.charCodeAt(0).toString(16));
					const changes = destinations(view.state.doc.toString())
						.filter(link => link.path === this.path)
						.map(({ from, to }) => ({ from, to, insert: replacement }));
					view.dispatch({ changes });
				};
				container.append(" ", button);
			}
			view.requestMeasure();
		};
		image.src = this.src;
		container.append(image);
		return container;
	}
}

export function localImage(url: string) {
	try {
		const path = decodeURIComponent(url.replace(/^<|>$/g, "").split(/[?#]/)[0]);
		if (/^(?![/\\])(?!.*:).*\.(png|jpe?g|gif)$/i.test(path)) return path;
	} catch { return; }
}

function destinations(text: string) {
	const images: { path: string; from: number; to: number }[] = [];
	parser.parse(text).iterate({ enter(node) {
		if (node.name !== "Image") return;
		const url = node.node.getChild("URL");
		if (!url) return;
		const path = localImage(text.slice(url.from, url.to));
		if (path) images.push({ path, from: url.from, to: url.to });
	} });
	return images;
}

export function imagePreviews(note: TextDocument, manager: EditorManager) {
	function render(state: import("@codemirror/state").EditorState) {
		const ranges = destinations(state.doc.toString()).map(({ path, to }) => {
			const next = path.replace(/^(?:\.\/)?[^/]+\.assets\//i, () => note.name.slice(0, -3) + ".assets/");
			const widget = new Preview(manager.imageUrl(note, path), path, next !== path ? next : undefined);
			return Decoration.widget({ widget, block: true, side: 1 }).range(state.doc.lineAt(to).to);
		});
		return Decoration.set(ranges);
	}
	return StateField.define<DecorationSet>({
		create: render,
		update: (value, transaction) => transaction.docChanged ? render(transaction.state) : value,
		provide: field => EditorView.decorations.from(field),
	});
}
