import { describe, expect, it } from "vitest";
import {
	COLLECTIONS,
	getPicture,
	PACKS,
	PICTURES,
	packOf,
	searchPictures,
} from "./library";

const isUnique = (items: unknown[]) => new Set(items).size === items.length;

describe("the picture library", () => {
	it("has unique, safe ids across all collections", () => {
		expect(isUnique(PICTURES.map(({ id }) => id))).toBe(true);
		expect(isUnique(PACKS.map(({ id }) => id))).toBe(true);
		for (const { id } of [...PICTURES, ...PACKS, ...COLLECTIONS]) {
			expect(id).toMatch(/^[a-z0-9-]+$/);
			// Those are names of the other sizes
			expect(id).not.toMatch(/-(large|thumb)$/);
		}
	});

	it("says what each picture is and who to credit", () => {
		for (const { credit, description } of COLLECTIONS) {
			expect(credit.text && description).toBeTruthy();
			expect(credit.link).toMatch(/^https:/);
		}
		for (const picture of PICTURES) {
			const { title, artist, date, link, width, height, large } = picture;
			expect(title && artist && date).toBeTruthy();
			expect(link).toMatch(/^https:/);
			expect(width > 0 && height > 0).toBe(true);
			// Otherwise the large copy wouldn't line up with the normal one
			const stretch = large ? (large.width / large.height / width) * height : 1;
			expect(Math.abs(stretch - 1)).toBeLessThan(0.01);
		}
	});

	it("only has packs of different pictures that exist", () => {
		const files = import.meta.glob<{
			packs: { pictures: string[] }[];
		}>("./collections/*.json", { eager: true, import: "default" });
		for (const { packs } of Object.values(files)) {
			for (const { pictures } of packs) {
				expect(pictures.length).toBeGreaterThan(1);
				expect(isUnique(pictures)).toBe(true);
				for (const id of pictures) expect(getPicture(id), id).toBeDefined();
			}
		}
	});

	it("holds every picture in at least one pack", () => {
		for (const { id } of PICTURES) expect(packOf(id), id).toBeDefined();
	});

	it("finds packs by name or collection, and pictures by artist or title", () => {
		const [pack] = PACKS;
		const [picture] = pack.pictures;
		expect(searchPictures(pack.name.toUpperCase()).packs).toContain(pack);
		expect(searchPictures(pack.collection.name).packs).toContain(pack);
		expect(searchPictures(picture.title).pictures).toContain(picture);
		expect(searchPictures(picture.artist).pictures).toContain(picture);
		expect(searchPictures("no such thing")).toEqual({
			packs: [],
			pictures: [],
		});
	});
});
