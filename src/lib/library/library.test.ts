import { describe, expect, it } from "vitest";
import type { TPicture } from "#/types/library";
import { filterPictures } from "./filter";
import { pictureInput, trimInput } from "./input";
import { formatDimensions, goodUpToPieces, isSameShape } from "./sizes";

const picture = (id: number, values: Partial<TPicture>): TPicture => ({
	id,
	title: "Untitled",
	artist: "",
	date: "",
	credit: "",
	link: "",
	width: 100,
	height: 100,
	tags: [],
	bytes: 1,
	inTrash: false,
	puzzle: { id: `p${id}`, width: 1600, height: 1600 },
	smallUrl: "",
	fullUrl: "",
	...values,
});

describe("filterPictures", () => {
	const pictures = [
		picture(1, { title: "Irises", tags: ["flowers", "van Gogh"], width: 4000 }),
		picture(2, { title: "Wheat Field", tags: ["van Gogh"], height: 5000 }),
		picture(3, { title: "Peonies", artist: "Manet", tags: ["flowers"] }),
	];
	const find = (search: string, tags: string[] = []) =>
		filterPictures(pictures, { search, tags, sort: "newest" }).map(
			({ id }) => id,
		);

	it("needs every chosen tag", () => {
		expect(find("", ["flowers"])).toEqual([3, 1]);
		expect(find("", ["flowers", "van Gogh"])).toEqual([1]);
	});

	it("finds words in titles, artists and tags", () => {
		expect(find("MANET")).toEqual([3]);
		expect(find("gogh field")).toEqual([2]);
	});

	it("sorts by the long side", () => {
		const sorted = filterPictures(pictures, {
			search: "",
			tags: [],
			sort: "largest",
		});
		expect(sorted.map(({ id }) => id)).toEqual([2, 1, 3]);
	});
});

describe("sizes", () => {
	it("rates the long side, whichever way up", () => {
		expect(goodUpToPieces({ width: 3811, height: 2809 })).toBe(500);
		expect(goodUpToPieces({ width: 2809, height: 4400 })).toBe(1000);
		expect(goodUpToPieces({ width: 1499, height: 1000 })).toBeNull();
	});

	it("allows for rounding when it compares shapes", () => {
		const original = { width: 3811, height: 2809 };
		expect(isSameShape(original, { width: 1600, height: 1179 })).toBe(true);
		expect(isSameShape(original, { width: 2809, height: 3811 })).toBe(false);
	});

	it("writes dimensions out", () => {
		expect(formatDimensions({ width: 4000, height: 950 })).toBe(
			"4,000 × 950 px",
		);
	});
});

describe("input", () => {
	it("tidies tags and refuses links that aren't to a site", () => {
		const input = { title: "Irises", tags: ["  van   Gogh "] };
		expect(pictureInput.parse(input).tags).toEqual(["van Gogh"]);
		expect(
			pictureInput.safeParse({ ...input, link: "javascript:alert(1)" }).success,
		).toBe(false);
	});

	it("refuses to trim everything away", () => {
		const sides = { top: 0, bottom: 0, left: 0.6, right: 0.6 };
		expect(trimInput.safeParse(sides).success).toBe(false);
	});
});
