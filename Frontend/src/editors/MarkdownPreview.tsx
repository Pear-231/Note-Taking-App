import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { EditorManager } from "./EditorManager";
import { localImage } from "./imagePreviews";
import type { TextDocument } from "./TextDocument";
import styles from "./EditorArea.module.css";

export function MarkdownPreview({ note, manager }: { note: TextDocument; manager: EditorManager }) {
	return <article className={styles.preview} aria-label="Markdown preview" tabIndex={0}>
		<div>
			{note.title && <h1>{note.title}</h1>}
			<Markdown skipHtml remarkPlugins={[remarkGfm]} components={{
				img({ src, alt }) {
					const path = typeof src === "string" && localImage(src);
					return path ? <img src={manager.imageUrl(note, path)} alt={alt ?? path} /> : <span>{alt}</span>;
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
