import { describe, expect, it } from "vitest";
import { searchCollections } from "#/lib/library/search";
import type { TCollection, TPicture } from "#/types/library";
import {
	allPacks,
	countFinished,
	maxPiecesFor,
	packOf,
	toPuzzleLibrary,
} from "./library";

const picture = (id: number, values: Partial<TPicture>): TPicture => ({
	id,
	title: "Untitled",
	artist: "",
	date: "",
	credit: "",
	link: "",
	width: 3600,
	height: 2400,
	tags: [],
	bytes: 1,
	inTrash: false,
	puzzle: { id: `p${id}`, width: 1600, height: 1067 },
	smallUrl: "",
	fullUrl: "",
	...values,
});

const boating = picture(1, { title: "Boating", artist: "Édouard Manet" });
const irises = picture(2, { title: "Irises", tags: ["Flowers"] });
const loose = picture(3, { title: "Loose" });

const collection = (
	id: number,
	name: string,
	packs: [string, TPicture[]][],
): TCollection => ({
	id,
	app: "puzzle",
	name,
	hidden: false,
	packs: packs.map(([packName, pictures], index) => ({
		id: id * 10 + index,
		name: packName,
		hidden: false,
		pictures,
	})),
});

const library = toPuzzleLibrary(
	[
		collection(1, "The Met", [
			["Empty", []],
			["Water", [boating]],
			["All", [boating, irises]],
		]),
		collection(2, "Nothing yet", [["Empty too", []]]),
	],
	[boating, irises, loose],
);

describe("puzzle library", () => {
	it("leaves out empty packs and collections, but knows every picture", () => {
		expect(allPacks(library).map(({ name }) => name)).toEqual(["Water", "All"]);
		expect(library.collections).toHaveLength(1);
		expect(library.images.map(({ id }) => id)).toEqual(["p1", "p2", "p3"]);
	});

	it("finds the pack a picture is in, if any", () => {
		expect(packOf(library, "p2")?.name).toBe("All");
		expect(packOf(library, "p3")).toBeUndefined();
	});

	it("counts a picture once, however many sizes were finished", () => {
		const finished = { p1: [100, 500], p3: [100] };
		const pack = allPacks(library)[1];
		expect(countFinished(pack, { started: [], finished })).toBe(1);
	});

	it("finds packs by name and pictures by artist, title or tag, once", () => {
		const names = (query: string) => {
			const { collections, pictures } = searchCollections(
				library.collections,
				query,
			);
			return [
				...collections.flatMap(({ packs }) => packs.map(({ name }) => name)),
				...pictures.map(({ title }) => title),
			];
		};
		expect(names("WATER")).toEqual(["Water"]);
		expect(names("edouard")).toEqual(["Boating"]);
		expect(names("flowers")).toEqual(["Irises"]);
		expect(names("loose")).toEqual([]);
	});
});

it("offers as many pieces as there are pixels for", () => {
	// The same as when these were set by hand
	expect(maxPiecesFor({ width: 3600, height: 2395 })).toBe(5000);
	expect(maxPiecesFor({ width: 3600, height: 1962 })).toBe(3000);
	expect(maxPiecesFor({ width: 1255, height: 1600 })).toBe(1000);
	expect(maxPiecesFor({ width: 90, height: 60 })).toBe(12);
});
