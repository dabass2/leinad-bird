import z from "zod";

const text = z.string().trim().max(500);
const name = z.string().trim().min(1, "Give it a name").max(100);
const id = z.number().int().positive();
const ids = z
	.array(id)
	.refine((list) => new Set(list).size === list.length, "Listed twice");

export const appInput = z.enum(["puzzle", "paint"]);

export const cleanTag = (tag: string) => tag.trim().replace(/\s+/g, " ");

const tags = z
	.array(z.string().transform(cleanTag).pipe(z.string().min(1).max(40)))
	.max(50);

export const pictureInput = z.object({
	title: text.min(1, "Give it a title"),
	artist: text.default(""),
	date: text.default(""),
	credit: text.default(""),
	// Shown as a link, so nothing like javascript:
	link: text
		.regex(/^https?:\/\//i, "Links start with https://")
		.or(z.literal(""))
		.default(""),
	tags: tags.default([]),
});
export type TPictureInput = z.input<typeof pictureInput>;

export const pictureChange = z
	.object({
		title: pictureInput.shape.title,
		artist: text,
		date: text,
		credit: text,
		link: pictureInput.shape.link.unwrap(),
		tags,
		inTrash: z.boolean(),
	})
	.partial();
export type TPictureChange = z.input<typeof pictureChange>;

/** How much of each side to cut off, as a share of the picture. */
const edge = z.number().min(0).max(0.9);
export const trimInput = z
	.object({ top: edge, right: edge, bottom: edge, left: edge })
	.refine(
		({ top, right, bottom, left }) =>
			top + bottom < 0.95 && left + right < 0.95,
		"That leaves nothing of the picture",
	);
export type TTrim = z.input<typeof trimInput>;

export const collectionInput = z.object({ app: appInput, name });
export const collectionChange = z
	.object({ name, hidden: z.boolean() })
	.partial();
export const collectionOrder = z.object({ app: appInput, ids });

export const packInput = z.object({ collectionId: id, name, pictureIds: ids });
export const packChange = z
	.object({ name, hidden: z.boolean(), collectionId: id, pictureIds: ids })
	.partial();
export const packOrder = z.object({ collectionId: id, ids });

export const passwordInput = z.object({ password: z.string().max(1000) });
