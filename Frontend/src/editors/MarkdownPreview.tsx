import { useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { EditorManager } from "./EditorManager";
import { localImage } from "./imagePreviews";
import type { TextDocument } from "./TextDocument";
import styles from "./EditorArea.module.css";

function PreviewImage({ src, description }: { src: string; description: string }) {
	const [available, setAvailable] = useState(true);
	return available
		? <img src={src} alt={description} onError={() => setAvailable(false)} />
		: <span className={styles.missingImage}>Image unavailable · {description}</span>;
}

export function MarkdownPreview({ note, manager }: { note: TextDocument; manager: EditorManager }) {
	return <article className={styles.preview} aria-label="Markdown preview" tabIndex={0}>
		<div>
			{note.title && <h1>{note.title}</h1>}
			<Markdown skipHtml remarkPlugins={[remarkGfm]} components={{
				img({ src, alt }) {
					const path = typeof src === "string" && localImage(src);
					if (!path) return <span>{alt}</span>;
					const url = manager.imageUrl(note, path);
					return <PreviewImage key={url} src={url} description={alt || path} />;
				},
				table({ children }) {
					return <div className={styles.previewTable} tabIndex={0} role="region" aria-label="Markdown table">
						<table>{children}</table>
					</div>;
				},
				a({ href, children }) {
					return href && /^https?:\/\//i.test(href)
						? <a href={href} target="_blank" rel="noreferrer">{children}</a>
						: <span>{children}</span>;
				},
			}}>{note.body}</Markdown>
		</div>
	</article>;
}
