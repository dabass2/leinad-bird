/**
 * The pictures that the puzzle and paint by number share. Each file in
 * `collections` is a collection, which is all it takes to add one. See the
 * README.
 */
interface TSize {
	width: number;
	height: number;
}

export interface TPicture extends TSize {
	/** Names its files and saved puzzles, so it can never change */
	id: string;
	title: string;
	/** Whoever made it */
	artist: string;
	date: string;
	/** A page about it */
	link: string;
	/** Of the detailed copy, if the original is sharp enough to have one */
	large?: TSize;
}

export interface TPack {
	/** In the address of its page */
	id: string;
	name: string;
	tags: string[];
	/** The first three are on its cover */
	pictures: TPicture[];
	collection: TCollection;
}

/** Where pictures come from, such as a museum. */
export interface TCollection {
	/** The name of its file, and in the address of its page */
	id: string;
	name: string;
	description: string;
	credit: { text: string; link: string };
	packs: TPack[];
}

/** A collection as it's written down, with packs naming their pictures. */
export interface TCollectionFile extends Omit<TCollection, "id" | "packs"> {
	packs: { id: string; name: string; tags: string[]; pictures: string[] }[];
	pictures: TPicture[];
}

const files = Object.entries(
	import.meta.glob<TCollectionFile>("./collections/*.json", {
		eager: true,
		import: "default",
	}),
);

export const PICTURES = files.flatMap(([, { pictures }]) => pictures);
const picturesById = new Map(PICTURES.map((each) => [each.id, each]));
export const getPicture = (id: string) => picturesById.get(id);

export const COLLECTIONS = files.map(([path, file]): TCollection => {
	const { name, description, credit } = file;
	const collection: TCollection = {
		id: path.replace(/^.*\/|\.json$/g, ""),
		name,
		description,
		credit,
		packs: [],
	};
	collection.packs = file.packs.map((pack) => ({
		...pack,
		pictures: pack.pictures.flatMap((id) => getPicture(id) ?? []),
		collection,
	}));
	return collection;
});
export const getCollection = (id: string) =>
	COLLECTIONS.find((each) => each.id === id);

/**
 * Progress belongs to pictures, not packs, so pictures can be in several packs
 * and be moved between them without anyone losing anything.
 */
export const PACKS = COLLECTIONS.flatMap(({ packs }) => packs);
export const getPack = (id: string) => PACKS.find((each) => each.id === id);

/** The first pack a picture is in. */
export const packOf = (pictureId: string) =>
	PACKS.find(({ pictures }) => pictures.some(({ id }) => id === pictureId));

export const PACK_TAGS = [...new Set(PACKS.flatMap(({ tags }) => tags))];

/** Ignores case and accents, so "edouard" finds Édouard Manet. */
const simplify = (text: string) =>
	text
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLowerCase();

/** Packs and pictures with every word somewhere in what's known about them. */
export function searchPictures(query: string) {
	const words = simplify(query).split(/\s+/).filter(Boolean);
	const matches = (...texts: string[]) => {
		const text = simplify(texts.join(" "));
		return words.every((word) => text.includes(word));
	};
	return {
		packs: PACKS.filter(({ name, tags, collection }) =>
			matches(name, collection.name, ...tags),
		),
		pictures: PICTURES.filter(({ title, artist, date }) =>
			matches(title, artist, date),
		),
	};
}

const fileUrl = (name: string) =>
	`${import.meta.env.BASE_URL}pictures/${name}.webp`;

export const pictureUrl = (id: string) => fileUrl(id);
export const thumbUrl = (id: string) => fileUrl(`${id}-thumb`);
/** Only there for pictures with a `large` size. */
export const largeUrl = (id: string) => fileUrl(`${id}-large`);
