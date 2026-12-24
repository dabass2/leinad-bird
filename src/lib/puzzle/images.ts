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
	/** Deep colour from the painting that the page and table take on */
	color: string;
}

/** Scans too small to offer a detailed version */
const NO_DETAIL = new Set(["oxbow", "venice", "cypresses"]);

/**
 * The most pieces each scan has enough detail for. Below about 40 pixels of
 * painting per piece, they turn to mush when zoomed in.
 */
const MAX_PIECES = 5000;
const FEWER_PIECES: Record<string, number> = {
	andes: 3000,
	oxbow: 1000,
	venice: 1000,
	cypresses: 1000,
};

export const maxPieces = (id: string) => FEWER_PIECES[id] ?? MAX_PIECES;

const image = (
	id: string,
	title: string,
	artist: string,
	date: string,
	metId: number,
	width: number,
	height: number,
	color: string,
): TPuzzleImage => ({
	id,
	title,
	artist,
	date,
	metId,
	width,
	height,
	color,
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
		"#1b3a5c",
	),
	image(
		"wheat-field",
		"Wheat Field with Cypresses",
		"Vincent van Gogh",
		"1889",
		436535,
		1600,
		1266,
		"#3f4a24",
	),
	image(
		"sainte-adresse",
		"Garden at Sainte-Adresse",
		"Claude Monet",
		"1867",
		437133,
		1600,
		1208,
		"#1d4a5a",
	),
	image(
		"harvesters",
		"The Harvesters",
		"Pieter Bruegel the Elder",
		"1565",
		435809,
		1600,
		1179,
		"#5c3d14",
	),
	image(
		"venice",
		"Venice, from the Porch of Madonna della Salute",
		"J. M. W. Turner",
		"ca. 1835",
		437853,
		1600,
		1193,
		"#2a5273",
	),
	image(
		"irises",
		"Irises",
		"Vincent van Gogh",
		"1890",
		436528,
		1600,
		1269,
		"#24503e",
	),
	image(
		"matterhorn",
		"Sunrise on the Matterhorn",
		"Albert Bierstadt",
		"after 1875",
		10158,
		1170,
		1600,
		"#613039",
	),
	image(
		"oxbow",
		"The Oxbow",
		"Thomas Cole",
		"1836",
		10497,
		1600,
		1087,
		"#3b4a26",
	),
	image(
		"unicorn",
		"The Unicorn Rests in a Garden",
		"French and Netherlandish",
		"1495–1505",
		467642,
		1093,
		1600,
		"#2f3520",
	),
	image(
		"boating",
		"Boating",
		"Édouard Manet",
		"1874",
		436947,
		1600,
		1208,
		"#29487a",
	),
	image(
		"andes",
		"Heart of the Andes",
		"Frederic Edwin Church",
		"1859",
		10481,
		1600,
		872,
		"#4a4218",
	),
	image(
		"cypresses",
		"Cypresses",
		"Vincent van Gogh",
		"1889",
		437980,
		1255,
		1600,
		"#1c4c3d",
	),
];

export const getPuzzleImage = (id: string) =>
	PUZZLE_IMAGES.find((img) => img.id === id);

export const puzzleImageUrl = (id: string) =>
	`${import.meta.env.BASE_URL}puzzle/${id}.webp`;

/** Over twice the resolution, for zooming in. Null if there isn't one. */
export const puzzleDetailUrl = (id: string) =>
	NO_DETAIL.has(id)
		? null
		: `${import.meta.env.BASE_URL}puzzle/${id}-large.webp`;

export const puzzleThumbUrl = (id: string) =>
	`${import.meta.env.BASE_URL}puzzle/${id}-thumb.webp`;

export const metUrl = ({ metId }: TPuzzleImage) =>
	`https://www.metmuseum.org/art/collection/search/${metId}`;
