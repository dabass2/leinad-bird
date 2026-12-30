import type { TCollection, TPicture } from "#/types/library";

export interface TPaintCategory {
	id: number;
	name: string;
	/** Never empty */
	pictures: TPicture[];
}

/** Every pack is a category. Leaves out empty ones, with nothing to paint. */
export function toPaintCategories(
	collections: TCollection[],
): TPaintCategory[] {
	return collections.flatMap(({ name, packs }) => {
		const filled = packs.filter(({ pictures }) => pictures.length > 0);
		return filled.map((pack) => ({
			id: pack.id,
			// A pack that's alone says less than the collection it's in
			name: filled.length > 1 ? pack.name : name,
			pictures: pack.pictures,
		}));
	});
}
