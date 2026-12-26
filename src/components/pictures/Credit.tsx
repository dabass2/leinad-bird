import type { TCollection } from "#/lib/pictures/library";

export function Credit({ collection }: { collection: TCollection }) {
	const { text, link } = collection.credit;
	return (
		<a
			href={link}
			target="_blank"
			rel="noreferrer"
			className="text-(--sea-ink)!"
		>
			{text}
		</a>
	);
}
