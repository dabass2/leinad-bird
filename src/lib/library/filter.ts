import type { TPicture } from "#/types/library";

export type TPictureSort = "newest" | "largest" | "title";

interface TFilter {
	search: string;
	/** A picture needs all of them */
	tags: string[];
	sort: TPictureSort;
}

const SORTS: Record<TPictureSort, (a: TPicture, b: TPicture) => number> = {
	newest: (a, b) => b.id - a.id,
	largest: (a, b) =>
		Math.max(b.width, b.height) - Math.max(a.width, a.height) || b.id - a.id,
	title: (a, b) => a.title.localeCompare(b.title),
};

/** Every word has to be in the title, the artist or a tag. */
export function filterPictures(
	pictures: TPicture[],
	{ search, tags, sort }: TFilter,
) {
	const words = search.toLowerCase().split(/\s+/).filter(Boolean);
	return pictures
		.filter((picture) => {
			const text = [picture.title, picture.artist, ...picture.tags]
				.join("\n")
				.toLowerCase();
			return (
				words.every((word) => text.includes(word)) &&
				tags.every((tag) => picture.tags.includes(tag))
			);
		})
		.sort(SORTS[sort]);
}
