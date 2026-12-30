import { expect, it } from "vitest";
import type { TLibraryPack, TPicture } from "#/types/library";
import { toPaintCategories } from "./categories";

const pack = (id: number, name: string, count = 1): TLibraryPack => ({
	id,
	name,
	hidden: false,
	pictures: Array.from({ length: count }, (_, i) => ({ id: i }) as TPicture),
});

it("makes a category of every pack with pictures", () => {
	const collection = { app: "paint", hidden: false } as const;
	const categories = toPaintCategories([
		{
			...collection,
			id: 1,
			name: "The Met",
			packs: [pack(1, "Flowers"), pack(2, "Empty", 0), pack(3, "People", 2)],
		},
		{ ...collection, id: 2, name: "Holidays", packs: [pack(4, "Pictures")] },
		{ ...collection, id: 3, name: "Nothing yet", packs: [] },
	]);
	expect(
		categories.map(({ id, name, pictures }) => [id, name, pictures.length]),
	).toEqual([
		[1, "Flowers", 1],
		[3, "People", 2],
		[4, "Holidays", 1],
	]);
});
