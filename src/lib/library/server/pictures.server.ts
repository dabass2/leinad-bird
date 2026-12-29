import { randomBytes } from "node:crypto";
import { count, eq, getTableColumns, inArray, sql } from "drizzle-orm";
import type z from "zod";
import type { TPicture, TTag } from "#/types/library";
import type { pictureChange, pictureInput, TTrim } from "../input";
import { cutSize, isSameShape } from "../sizes";
import { convertUpload, type TConverted, trimEdges } from "./convert.server";
import { libraryDb } from "./db.server";
import { RequestError } from "./errors";
import {
	deleteCopies,
	readCopy,
	type TCopy,
	writeCopies,
} from "./files.server";
import { groupBy } from "./group";
import { pictures, pictureTags, tags } from "./schema";

type TRow = typeof pictures.$inferSelect;

function toPicture(row: TRow, tagNames: string[]): TPicture {
	const {
		format: _,
		version,
		trashedAt,
		puzzleId,
		puzzleWidth,
		puzzleHeight,
		...rest
	} = row;
	const url = (copy: TCopy) => `/api/pictures/${row.id}/${copy}?v=${version}`;
	return {
		...rest,
		tags: tagNames,
		inTrash: trashedAt !== null,
		puzzle: { id: puzzleId, width: puzzleWidth, height: puzzleHeight },
		smallUrl: url("small"),
		fullUrl: url("full"),
	};
}

/** For a new picture, or one whose shape changed: old progress doesn't fit. */
function newPuzzle(size: { width: number; height: number }) {
	const { width, height } = cutSize(size);
	return {
		// The letter keeps it from being taken for a number in an address
		puzzleId: `p${randomBytes(6).toString("hex")}`,
		puzzleWidth: width,
		puzzleHeight: height,
	};
}

/** All of them, the ones in the trash too, with the newest first. */
export async function listPictures() {
	const db = await libraryDb();
	const [rows, tagRows] = await db.batch([
		db.select().from(pictures).orderBy(sql`${pictures.id} DESC`),
		db
			.select({ pictureId: pictureTags.pictureId, name: tags.name })
			.from(pictureTags)
			.innerJoin(tags, eq(tags.id, pictureTags.tagId))
			.orderBy(tags.name),
	]);
	const tagsOf = groupBy(tagRows, (row) => row.pictureId);
	return rows.map((row) =>
		toPicture(row, tagsOf.get(row.id)?.map(({ name }) => name) ?? []),
	);
}

async function getRow(id: number) {
	const db = await libraryDb();
	const [row] = await db.select().from(pictures).where(eq(pictures.id, id));
	if (!row) throw new RequestError(404, "That picture isn't there anymore");
	return row;
}

export async function getPicture(id: number) {
	const db = await libraryDb();
	const [row, tagRows] = await Promise.all([
		getRow(id),
		db
			.select({ name: tags.name })
			.from(tags)
			.innerJoin(pictureTags, eq(tags.id, pictureTags.tagId))
			.where(eq(pictureTags.pictureId, id))
			.orderBy(tags.name),
	]);
	return toPicture(
		row,
		tagRows.map(({ name }) => name),
	);
}

export async function listTags(): Promise<TTag[]> {
	const db = await libraryDb();
	return db
		.select({ name: tags.name, count: count(pictureTags.pictureId) })
		.from(tags)
		.innerJoin(pictureTags, eq(tags.id, pictureTags.tagId))
		.groupBy(tags.id)
		.orderBy(tags.name);
}

/** Makes the tags that are new, and drops the ones no picture has anymore. */
async function setTags(pictureId: number, names: string[]) {
	const db = await libraryDb();
	await db.batch([
		db.delete(pictureTags).where(eq(pictureTags.pictureId, pictureId)),
		...names.map((name) =>
			db.insert(tags).values({ name }).onConflictDoNothing(),
		),
		...names.map((name) =>
			db
				.insert(pictureTags)
				.select(
					db
						.select({
							pictureId: sql<number>`${pictureId}`.as("picture_id"),
							tagId: sql<number>`${tags.id}`.as("tag_id"),
						})
						.from(tags)
						.where(eq(tags.name, name)),
				)
				.onConflictDoNothing(),
		),
		dropUnusedTags(db),
	]);
}

const dropUnusedTags = (db: Awaited<ReturnType<typeof libraryDb>>) =>
	db
		.delete(tags)
		.where(sql`${tags.id} NOT IN (SELECT tag_id FROM picture_tags)`);

export async function addPicture(
	upload: Buffer,
	{ tags: tagNames, ...details }: z.output<typeof pictureInput>,
) {
	const db = await libraryDb();
	const { copies, ...file } = await convertUpload(upload);
	const [row] = await db
		.insert(pictures)
		.values({ ...details, ...file, ...newPuzzle(file), version: 1 })
		.returning();
	try {
		await writeCopies(row, copies);
		await setTags(row.id, tagNames);
	} catch (err) {
		// Such as when the disk is full
		await db.delete(pictures).where(eq(pictures.id, row.id));
		await deleteCopies(row);
		throw err;
	}
	return getPicture(row.id);
}

export async function changePicture(
	id: number,
	{ tags: tagNames, inTrash, ...details }: z.output<typeof pictureChange>,
) {
	const db = await libraryDb();
	await getRow(id);
	const values = {
		...details,
		...(inTrash !== undefined && { trashedAt: inTrash ? new Date() : null }),
	};
	if (Object.keys(values).length > 0) {
		await db.update(pictures).set(values).where(eq(pictures.id, id));
	}
	if (tagNames) await setTags(id, tagNames);
	return getPicture(id);
}

/** New files get a new version, and the old ones go once it's in place. */
async function replaceFiles(
	row: TRow,
	{ copies, ...file }: TConverted,
	isOtherShape: boolean,
) {
	const db = await libraryDb();
	const values = { ...file, ...(isOtherShape && newPuzzle(file)) };
	const next = { ...row, ...file, version: row.version + 1 };
	try {
		await writeCopies(next, copies);
		const changed = await db
			.update(pictures)
			.set({ ...values, version: next.version })
			.where(
				sql`${pictures.id} = ${row.id} AND ${pictures.version} = ${row.version}`,
			);
		if (changed.rowsAffected === 0) {
			throw new RequestError(409, "The picture was changed meanwhile");
		}
	} catch (err) {
		// After a clash, the files with this version may belong to the other change
		if (!(err instanceof RequestError)) await deleteCopies(next);
		throw err;
	}
	await deleteCopies(row);
	return getPicture(row.id);
}

export async function swapFile(
	id: number,
	upload: Buffer,
	allowOtherShape: boolean,
) {
	const row = await getRow(id);
	const converted = await convertUpload(upload);
	const isOtherShape = !isSameShape(row, converted);
	if (isOtherShape && !allowOtherShape) {
		throw new RequestError(
			409,
			"The new file has a different shape",
			"other-shape",
		);
	}
	return replaceFiles(row, converted, isOtherShape);
}

export async function trimPicture(id: number, trim: TTrim) {
	const row = await getRow(id);
	const full = await readCopy(row, "full");
	return replaceFiles(row, await trimEdges(full, row, trim), true);
}

export async function deleteForGood(ids: number[]) {
	const db = await libraryDb();
	const { id, version, format, trashedAt } = getTableColumns(pictures);
	const rows = await db
		.select({ id, version, format, trashedAt })
		.from(pictures)
		.where(inArray(pictures.id, ids));
	const trashed = rows.filter((row) => row.trashedAt !== null);
	if (trashed.length < ids.length) {
		throw new RequestError(409, "Move it to the trash first");
	}
	await db.batch([
		db.delete(pictures).where(inArray(pictures.id, ids)),
		dropUnusedTags(db),
	]);
	for (const row of trashed) await deleteCopies(row);
}

export async function readPictureFile(id: number, copy: TCopy) {
	const row = await getRow(id);
	return {
		file: await readCopy(row, copy),
		type: `image/${row.format}`,
		version: row.version,
		inTrash: row.trashedAt !== null,
	};
}
