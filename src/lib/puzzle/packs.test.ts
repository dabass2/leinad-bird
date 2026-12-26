import { describe, expect, it } from "vitest";
import { getPuzzleImage, PUZZLE_IMAGES } from "./images";
import { countFinished, PACKS, packOf, searchPuzzles } from "./packs";

describe("packs", () => {
	it("holds every picture in at least one pack", () => {
		for (const { id } of PUZZLE_IMAGES) expect(packOf(id)).toBeDefined();
	});

	it("has unique ids and no picture twice in a pack", () => {
		expect(new Set(PACKS.map(({ id }) => id)).size).toBe(PACKS.length);
		for (const { pictures } of PACKS) {
			expect(new Set(pictures).size).toBe(pictures.length);
			expect(pictures.length).toBeGreaterThan(1);
			expect(pictures.every(({ id }) => getPuzzleImage(id))).toBe(true);
		}
	});

	it("counts a picture once, however many sizes were finished", () => {
		const [pack] = PACKS;
		const finished = { [pack.pictures[0].id]: [100, 500] };
		expect(countFinished(pack, { started: [], finished })).toBe(1);
	});

	it("finds packs by name and pictures by artist or title", () => {
		const [pack] = PACKS;
		const [picture] = pack.pictures;
		expect(searchPuzzles(pack.name.toUpperCase()).packs).toContain(pack);
		expect(searchPuzzles(picture.title).pictures).toContain(picture);
		expect(searchPuzzles(picture.artist).pictures).toContain(picture);
		expect(searchPuzzles("no such thing")).toEqual({ packs: [], pictures: [] });
	});
});
