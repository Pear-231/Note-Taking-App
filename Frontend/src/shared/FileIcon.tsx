export function FileIcon({ name }: { name: string }) {
	if (/\.(?:png|jpe?g|gif)$/i.test(name)) return (
		<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" fill="none">
			<rect x="1.5" y="2.5" width="13" height="11" rx="1" />
			<circle cx="5" cy="6" r="1" />
			<path d="M2 12l4-3 2 2 3-4 3 4" />
		</svg>
	);
	const markdown = /\.md$/i.test(name);
	return (
		<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none"
			stroke={markdown ? "var(--link)" : "currentColor"} strokeLinejoin="round">
			{markdown ? (
				<path strokeWidth="1.4" d="M1.5 12V4l3 4 3-4v8 M12 4v8m-3-3 3 3 3-3" />
			) : (
				<path d="M3.5 1.5h6l3 3v10h-9z M9.5 1.5v3h3 M5.5 8h5 M5.5 10.5h4" />
			)}
		</svg>
	);
}
