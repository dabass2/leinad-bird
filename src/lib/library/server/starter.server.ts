import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { eq, inArray } from "drizzle-orm";
import { cutSize } from "../sizes";
import { keepAsFull } from "./convert.server";
import type { TLibraryDb } from "./db.server";
import { deleteCopies, writeCopies } from "./files.server";
import {
	collections,
	done,
	packPictures,
	packs,
	pictures,
	pictureTags,
	tags,
} from "./schema";

const DONE = "starter-pictures";

/** From the folder of the site, and from that of a built one. */
const FOLDERS = ["public/starter-pictures", ".output/public/starter-pictures"];

const THE_MET = "The Metropolitan Museum of Art";

/**
 * The pictures from before there was a library, in the size they were shown
 * at. Their names are what browsers have progress saved under.
 */
const PICTURES = [
	[
		"great-wave",
		"Under the Wave off Kanagawa",
		"Katsushika Hokusai",
		"ca. 1830–32",
		45434,
	],
	[
		"wheat-field",
		"Wheat Field with Cypresses",
		"Vincent van Gogh",
		"1889",
		436535,
	],
	[
		"sainte-adresse",
		"Garden at Sainte-Adresse",
		"Claude Monet",
		"1867",
		437133,
	],
	["harvesters", "The Harvesters", "Pieter Bruegel the Elder", "1565", 435809],
	[
		"venice",
		"Venice, from the Porch of Madonna della Salute",
		"J. M. W. Turner",
		"ca. 1835",
		437853,
	],
	["irises", "Irises", "Vincent van Gogh", "1890", 436528],
	[
		"matterhorn",
		"Sunrise on the Matterhorn",
		"Albert Bierstadt",
		"after 1875",
		10158,
	],
	["oxbow", "The Oxbow", "Thomas Cole", "1836", 10497],
	[
		"unicorn",
		"The Unicorn Rests in a Garden",
		"French and Netherlandish",
		"1495–1505",
		467642,
	],
	["boating", "Boating", "Édouard Manet", "1874", 436947],
	["andes", "Heart of the Andes", "Frederic Edwin Church", "1859", 10481],
	["cypresses", "Cypresses", "Vincent van Gogh", "1889", 437980],
] as const;

type TName = (typeof PICTURES)[number][0];

const PUZZLE_PACKS: [string, TName[]][] = [
	["Van Gogh", ["wheat-field", "cypresses", "irises"]],
	["By the water", ["great-wave", "venice", "boating", "sainte-adresse"]],
	["Mountains and valleys", ["andes", "matterhorn", "oxbow"]],
	[
		"Fields and gardens",
		["sainte-adresse", "irises", "harvesters", "unicorn", "wheat-field"],
	],
	["Before 1600", ["unicorn", "harvesters"]],
];
const PAINT_PACKS: [string, TName[]][] = [
	["Paintings", PICTURES.map(([name]) => name)],
];

/**
 * Puts the pictures both apps always had in a library that hasn't had them yet,
 * in a collection for each app. Once only, so they can be deleted after that.
 */
export async function addStarterPictures(db: TLibraryDb) {
	const already = await db.select().from(done).where(eq(done.name, DONE));
	if (already.length > 0) return;
	const folder = FOLDERS.find((path) => existsSync(path));
	if (!folder) throw new Error("The folder with the starter pictures is gone");

	const idOf = new Map<TName, number>();
	for (const [name, title, artist, date, metId] of PICTURES) {
		// There if an earlier try was cut short
		const [found] = await db
			.select({ id: pictures.id })
			.from(pictures)
			.where(eq(pictures.puzzleId, name));
		if (found) {
			idOf.set(name, found.id);
			continue;
		}
		const { copies, ...file } = await keepAsFull(
			await readFile(join(folder, `${name}.webp`)),
		);
		const { width, height } = cutSize(file);
		const [row] = await db
			.insert(pictures)
			.values({
				...file,
				title,
				artist,
				date,
				credit: THE_MET,
				link: `https://www.metmuseum.org/art/collection/search/${metId}`,
				version: 1,
				puzzleId: name,
				puzzleWidth: width,
				puzzleHeight: height,
			})
			.returning();
		try {
			await writeCopies(row, copies);
		} catch (err) {
			await db.delete(pictures).where(eq(pictures.id, row.id));
			await deleteCopies(row);
			throw err;
		}
		idOf.set(name, row.id);
	}
	await addCollections(db, idOf);
}

/** All at once, along with the note that it's done, so it can't half happen. */
async function addCollections(db: TLibraryDb, idOf: Map<TName, number>) {
	const nextId = async (table: typeof collections | typeof packs) => {
		const rows = await db.select({ id: table.id }).from(table);
		return Math.max(0, ...rows.map(({ id }) => id)) + 1;
	};
	const pictureId = (name: TName) => idOf.get(name) ?? 0;
	const firstCollection = await nextId(collections);
	const firstPack = await nextId(packs);
	const newCollections = (["puzzle", "paint"] as const).map((app, index) => ({
		id: firstCollection + index,
		app,
		name: "The Met",
		hidden: false,
		// Before any others
		position: -1,
	}));
	const newPacks = [
		...PUZZLE_PACKS.map((pack) => ({ pack, collectionId: firstCollection })),
		...PAINT_PACKS.map((pack) => ({ pack, collectionId: firstCollection + 1 })),
	].map(({ pack: [name, names], collectionId }, index) => ({
		row: {
			id: firstPack + index,
			collectionId,
			name,
			hidden: false,
			position: index,
		},
		names,
	}));
	await db.batch([
		db.insert(collections).values(newCollections),
		db.insert(packs).values(newPacks.map(({ row }) => row)),
		db.insert(packPictures).values(
			newPacks.flatMap(({ row, names }) =>
				names.map((name, position) => ({
					packId: row.id,
					pictureId: pictureId(name),
					position,
				})),
			),
		),
		db.insert(tags).values({ name: "The Met" }).onConflictDoNothing(),
		db
			.insert(pictureTags)
			.select(
				db
					.select({ pictureId: pictures.id, tagId: tags.id })
					.from(pictures)
					.innerJoin(tags, eq(tags.name, "The Met"))
					.where(inArray(pictures.id, [...idOf.values()])),
			)
			.onConflictDoNothing(),
		db.insert(done).values({ name: DONE }),
	]);
}
