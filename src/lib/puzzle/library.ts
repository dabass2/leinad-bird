import type { QueryClient } from "@tanstack/react-query";
import { picturesQuery, shownCollectionsQuery } from "#/lib/library/api";
import type { TCollection, TPicture, TPictureDetails } from "#/types/library";
import { PIECE_COUNTS } from "./game";
import type { TProgressIndex } from "./storage";

/** A picture from the library, as a puzzle. */
export interface TPuzzleImage extends TPictureDetails {
	/** Progress is saved under this */
	id: string;
	/** What it's cut at, rather than the pixels it has */
	width: number;
	height: number;
	maxPieces: number;
	tags: string[];
	smallUrl: string;
	fullUrl: string;
}

export interface TPack {
	id: number;
	name: string;
	/** Never empty */
	pictures: TPuzzleImage[];
}

export interface TPuzzleCollection {
	id: number;
	name: string;
	/** Never empty */
	packs: TPack[];
}

export interface TPuzzleLibrary {
	collections: TPuzzleCollection[];
	/** Every picture, so that those no longer in a pack can still be finished */
	images: TPuzzleImage[];
}

/** Pixels a piece needs to look sharp up close, 40 by 40 */
const PIXELS_PER_PIECE = 1600;

/** The most pieces a picture has enough pixels for. */
export function maxPiecesFor({
	width,
	height,
}: {
	width: number;
	height: number;
}) {
	const most = (width * height) / PIXELS_PER_PIECE;
	return PIECE_COUNTS.reduce<number>(
		(best, count) => (count <= most ? count : best),
		PIECE_COUNTS[0],
	);
}

export const toPuzzleImage = (picture: TPicture): TPuzzleImage => {
	const { title, artist, date, credit, link, tags, smallUrl, fullUrl } =
		picture;
	return {
		...picture.puzzle,
		title,
		artist,
		date,
		credit,
		link,
		tags,
		smallUrl,
		fullUrl,
		maxPieces: maxPiecesFor(picture),
	};
};

/** Leaves out what's empty, as there would be nothing to see. */
export function toPuzzleLibrary(
	collections: TCollection[],
	pictures: TPicture[],
): TPuzzleLibrary {
	return {
		collections: collections
			.map(({ id, name, packs }) => ({
				id,
				name,
				packs: packs
					.filter((pack) => pack.pictures.length > 0)
					.map((pack) => ({
						id: pack.id,
						name: pack.name,
						pictures: pack.pictures.map(toPuzzleImage),
					})),
			}))
			.filter(({ packs }) => packs.length > 0),
		images: pictures.map(toPuzzleImage),
	};
}

/** How long to go without asking the server for the pictures again */
const FRESH_MS = 60_000;

export async function loadPuzzleLibrary(queryClient: QueryClient) {
	const [collections, pictures] = await Promise.all([
		queryClient.fetchQuery({
			...shownCollectionsQuery("puzzle"),
			staleTime: FRESH_MS,
		}),
		queryClient.fetchQuery({ ...picturesQuery, staleTime: FRESH_MS }),
	]);
	return toPuzzleLibrary(collections, pictures);
}

export const allPacks = ({ collections }: TPuzzleLibrary) =>
	collections.flatMap(({ packs }) => packs);

/** The first pack with a picture, for opening it from elsewhere. */
export const packOf = (library: TPuzzleLibrary, imageId: string) =>
	allPacks(library).find(({ pictures }) =>
		pictures.some(({ id }) => id === imageId),
	);

/** Pictures finished at any size. */
export const countFinished = (
	{ pictures }: TPack,
	{ finished }: TProgressIndex,
) => pictures.filter(({ id }) => finished[id]?.length).length;

export const nameWithArtist = ({ title, artist }: TPuzzleImage) =>
	artist ? `${title} by ${artist}` : title;

/** Without accents, so that "edouard" finds Édouard. */
const simplify = (text: string) =>
	text
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLowerCase();

/** Collections with only the packs that match, and pictures from any pack. */
export function searchPuzzles({ collections }: TPuzzleLibrary, query: string) {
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
