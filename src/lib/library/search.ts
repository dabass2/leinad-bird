interface TSearchable {
	id: string | number;
	title: string;
	artist: string;
	date: string;
	tags: string[];
}

/** Without accents, so that "edouard" finds Édouard. */
const simplify = (text: string) =>
	text
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLowerCase();

/** Collections with only the packs that match, and pictures from any pack. */
export function searchCollections<
	TPicture extends TSearchable,
	TPack extends { name: string; pictures: TPicture[] },
	TCollection extends { name: string; packs: TPack[] },
>(
	collections: (TCollection & {
		packs: (TPack & { pictures: TPicture[] })[];
	})[],
	query: string,
) {
	const words = simplify(query).split(/\s+/).filter(Boolean);
	const matches = (...texts: string[]) => {
		const text = simplify(texts.join(" "));
		return words.every((word) => text.includes(word));
	};
	const pictures = new Map(
		collections
			.flatMap(({ packs }) => packs)
			.flatMap((pack) => pack.pictures)
			.map((picture) => [picture.id, picture]),
	);
	return {
		collections: collections
			.map((collection) => ({
				...collection,
				packs: collection.packs.filter(({ name }) =>
					matches(name, collection.name),
				),
			}))
			.filter(({ packs }) => packs.length > 0),
		pictures: [...pictures.values()].filter(({ title, artist, date, tags }) =>
			matches(title, artist, date, ...tags),
		),
	};
}
