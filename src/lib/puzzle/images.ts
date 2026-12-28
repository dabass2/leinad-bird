/**
 * Artwork from The Met's Open Access collection, all public domain (CC0). The
 * files in public/puzzle are resized and trimmed copies of the scans in
 * Google's public mirror: storage.googleapis.com/gcs-public-data--met
 */
export interface TPuzzleImage {
	id: string;
	title: string;
	artist: string;
	date: string;
	/** Object id in the Met's collection */
	metId: number;
	/** Pixel size of the full image; saved progress is in these units */
	width: number;
	height: number;
}

/** Above this, pieces need the large picture not to turn to mush up close */
const NORMAL_MAX_PIECES = 1000;

/**
 * The most pieces each scan has enough detail for, at about 40 pixels of
 * painting per piece. Any that go over `NORMAL_MAX_PIECES` need a large file.
 */
const MAX_PIECES = 5000;
const FEWER_PIECES: Record<string, number> = {
	andes: 3000,
	oxbow: NORMAL_MAX_PIECES,
	venice: NORMAL_MAX_PIECES,
	cypresses: NORMAL_MAX_PIECES,
};

/**
 * Pictures that show their large copy at every piece count. A trial, to see if
 * it looks better zoomed in and still runs well on an iPad.
 */
const ALWAYS_LARGE = new Set(["harvesters"]);

export const maxPieces = (id: string) => FEWER_PIECES[id] ?? MAX_PIECES;

const image = (
	id: string,
	title: string,
	artist: string,
	date: string,
	metId: number,
	width: number,
	height: number,
): TPuzzleImage => ({
	id,
	title,
	artist,
	date,
	metId,
	width,
	height,
});

export const PUZZLE_IMAGES: TPuzzleImage[] = [
	image(
		"great-wave",
		"Under the Wave off Kanagawa",
		"Katsushika Hokusai",
		"ca. 1830–32",
		45434,
		1600,
		1064,
	),
	image(
		"wheat-field",
		"Wheat Field with Cypresses",
		"Vincent van Gogh",
		"1889",
		436535,
		1600,
		1266,
	),
	image(
		"sainte-adresse",
		"Garden at Sainte-Adresse",
		"Claude Monet",
		"1867",
		437133,
		1600,
		1208,
	),
	image(
		"harvesters",
		"The Harvesters",
		"Pieter Bruegel the Elder",
		"1565",
		435809,
		1600,
		1179,
	),
	image(
		"venice",
		"Venice, from the Porch of Madonna della Salute",
		"J. M. W. Turner",
		"ca. 1835",
		437853,
		1600,
		1193,
	),
	image("irises", "Irises", "Vincent van Gogh", "1890", 436528, 1600, 1269),
	image(
		"matterhorn",
		"Sunrise on the Matterhorn",
		"Albert Bierstadt",
		"after 1875",
		10158,
		1170,
		1600,
	),
	image("oxbow", "The Oxbow", "Thomas Cole", "1836", 10497, 1600, 1087),
	image(
		"unicorn",
		"The Unicorn Rests in a Garden",
		"French and Netherlandish",
		"1495–1505",
		467642,
		1093,
		1600,
	),
	image("boating", "Boating", "Édouard Manet", "1874", 436947, 1600, 1208),
	image(
		"andes",
		"Heart of the Andes",
		"Frederic Edwin Church",
		"1859",
		10481,
		1600,
		872,
	),
	image(
		"cypresses",
		"Cypresses",
		"Vincent van Gogh",
		"1889",
		437980,
		1255,
		1600,
	),
];

export const getPuzzleImage = (id: string) =>
	PUZZLE_IMAGES.find((img) => img.id === id);

export const puzzleImageUrl = (id: string) =>
	`${import.meta.env.BASE_URL}puzzle/${id}.webp`;

/**
 * Over twice the resolution, for puzzles with many pieces. Null for the rest,
 * as it takes up five times the memory and hardly shows.
 */
export const puzzleDetailUrl = (id: string, pieces: number) =>
	pieces > NORMAL_MAX_PIECES || ALWAYS_LARGE.has(id)
		? `${import.meta.env.BASE_URL}puzzle/${id}-large.webp`
		: null;

export const puzzleThumbUrl = (id: string) =>
	`${import.meta.env.BASE_URL}puzzle/${id}-thumb.webp`;

export const metUrl = ({ metId }: TPuzzleImage) =>
	`https://www.metmuseum.org/art/collection/search/${metId}`;
