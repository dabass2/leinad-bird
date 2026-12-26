import { getPuzzleImage, PUZZLE_IMAGES, type TPuzzleImage } from "./images";
import type { TProgressIndex } from "./storage";

export const PACK_TAGS = ["Painters", "Nature", "Places", "History"] as const;
export type TPackTag = (typeof PACK_TAGS)[number];

export interface TPack {
	/** In the address of its page */
	id: string;
	name: string;
	tags: TPackTag[];
	/** The first three are on its cover */
	pictures: TPuzzleImage[];
}

/**
 * Progress belongs to pictures, not packs, so pictures can be in several packs
 * and be moved between them without anyone losing anything.
 */
const pack = (
	id: string,
	name: string,
	tags: TPackTag[],
	pictureIds: string[],
): TPack => ({
	id,
	name,
	tags,
	pictures: pictureIds.flatMap((pictureId) => getPuzzleImage(pictureId) ?? []),
});

export const PACKS: TPack[] = [
	pack(
		"van-gogh",
		"Van Gogh",
		["Painters"],
		["wheat-field", "cypresses", "irises"],
	),
	pack(
		"by-the-water",
		"By the water",
		["Nature", "Places"],
		["great-wave", "venice", "boating", "sainte-adresse"],
	),
	pack(
		"mountains",
		"Mountains and valleys",
		["Nature", "Places"],
		["andes", "matterhorn", "oxbow"],
	),
	pack(
		"gardens",
		"Fields and gardens",
		["Nature"],
		["sainte-adresse", "irises", "harvesters", "unicorn", "wheat-field"],
	),
	pack("before-1600", "Before 1600", ["History"], ["unicorn", "harvesters"]),
];

export const getPack = (id: string) => PACKS.find((each) => each.id === id);

/** The first pack a picture is in. */
export const packOf = (imageId: string) =>
	PACKS.find(({ pictures }) => pictures.some(({ id }) => id === imageId));

/** A picture counts once it's been finished at any size. */
export const countFinished = (
	{ pictures }: TPack,
	{ finished }: TProgressIndex,
) => pictures.filter(({ id }) => finished[id]?.length).length;

/** Ignores case and accents, so "edouard" finds Édouard Manet. */
const simplify = (text: string) =>
	text
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLowerCase();

/** Packs and pictures with every word somewhere in what's known about them. */
export function searchPuzzles(query: string) {
	const words = simplify(query).split(/\s+/).filter(Boolean);
	const matches = (...texts: string[]) => {
		const text = simplify(texts.join(" "));
		return words.every((word) => text.includes(word));
	};
	return {
		packs: PACKS.filter(({ name, tags }) => matches(name, ...tags)),
		pictures: PUZZLE_IMAGES.filter(({ title, artist, date }) =>
			matches(title, artist, date),
		),
	};
}
