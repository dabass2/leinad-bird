import {
	index,
	integer,
	primaryKey,
	sqliteTable,
	text,
} from "drizzle-orm/sqlite-core";

// The tables are made by the steps in db.server.ts. A change here needs a new
// step there.

export const pictures = sqliteTable("pictures", {
	// Never used again, even after a picture is deleted for good
	id: integer("id").primaryKey({ autoIncrement: true }),
	title: text("title").notNull(),
	artist: text("artist").notNull(),
	date: text("date").notNull(),
	credit: text("credit").notNull(),
	link: text("link").notNull(),
	width: integer("width").notNull(),
	height: integer("height").notNull(),
	format: text("format").notNull(),
	/** Goes up whenever the files change, as browsers keep them for good */
	version: integer("version").notNull(),
	bytes: integer("bytes").notNull(),
	/** Never changes while the picture keeps its shape: progress hangs on it */
	puzzleId: text("puzzle_id").notNull(),
	puzzleWidth: integer("puzzle_width").notNull(),
	puzzleHeight: integer("puzzle_height").notNull(),
	trashedAt: integer("trashed_at", { mode: "timestamp_ms" }),
});

export const tags = sqliteTable("tags", {
	id: integer("id").primaryKey(),
	name: text("name").notNull().unique(),
});

export const pictureTags = sqliteTable(
	"picture_tags",
	{
		pictureId: integer("picture_id")
			.notNull()
			.references(() => pictures.id, { onDelete: "cascade" }),
		tagId: integer("tag_id")
			.notNull()
			.references(() => tags.id, { onDelete: "cascade" }),
	},
	(table) => [primaryKey({ columns: [table.pictureId, table.tagId] })],
);

export const collections = sqliteTable("collections", {
	id: integer("id").primaryKey({ autoIncrement: true }),
	app: text("app", { enum: ["puzzle", "paint"] }).notNull(),
	name: text("name").notNull(),
	hidden: integer("hidden", { mode: "boolean" }).notNull(),
	position: integer("position").notNull(),
});

export const packs = sqliteTable(
	"packs",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		collectionId: integer("collection_id")
			.notNull()
			.references(() => collections.id, { onDelete: "cascade" }),
		name: text("name").notNull(),
		hidden: integer("hidden", { mode: "boolean" }).notNull(),
		position: integer("position").notNull(),
	},
	(table) => [index("packs_collection").on(table.collectionId)],
);

/** What has been done to this library once, and never needs doing again. */
export const done = sqliteTable("done", { name: text("name").primaryKey() });

export const packPictures = sqliteTable(
	"pack_pictures",
	{
		packId: integer("pack_id")
			.notNull()
			.references(() => packs.id, { onDelete: "cascade" }),
		pictureId: integer("picture_id")
			.notNull()
			.references(() => pictures.id, { onDelete: "cascade" }),
		position: integer("position").notNull(),
	},
	(table) => [primaryKey({ columns: [table.packId, table.pictureId] })],
);
