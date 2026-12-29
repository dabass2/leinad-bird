import { asc, eq, inArray, sql } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import type z from "zod";
import type { TCollection, TLibraryApp } from "#/types/library";
import type { collectionChange, packChange } from "../input";
import { libraryDb } from "./db.server";
import { RequestError } from "./errors";
import { groupBy } from "./group";
import { listPictures } from "./pictures.server";
import { collections, packPictures, packs, pictures } from "./schema";

const GONE = "That isn't there anymore";

const last = (table: SQLiteTable) =>
	sql<number>`(SELECT coalesce(max(position), 0) + 1 FROM ${table})`;

/** An app's collections with their packs. Visitors don't get hidden ones. */
export async function listCollections(
	app: TLibraryApp,
	withHidden: boolean,
): Promise<TCollection[]> {
	const db = await libraryDb();
	const [allPictures, [collectionRows, packRows, links]] = await Promise.all([
		listPictures(),
		db.batch([
			db
				.select()
				.from(collections)
				.where(eq(collections.app, app))
				.orderBy(asc(collections.position)),
			db.select().from(packs).orderBy(asc(packs.position)),
			db.select().from(packPictures).orderBy(asc(packPictures.position)),
		]),
	]);
	const pictureById = new Map(
		allPictures
			.filter((picture) => !picture.inTrash)
			.map((picture) => [picture.id, picture]),
	);
	const linksOf = groupBy(links, (link) => link.packId);
	const packsOf = groupBy(
		packRows.filter((pack) => withHidden || !pack.hidden),
		(pack) => pack.collectionId,
	);
	return collectionRows
		.filter((collection) => withHidden || !collection.hidden)
		.map(({ position: _, ...collection }) => ({
			...collection,
			packs: (packsOf.get(collection.id) ?? []).map(({ id, name, hidden }) => ({
				id,
				name,
				hidden,
				pictures: (linksOf.get(id) ?? []).flatMap(
					({ pictureId }) => pictureById.get(pictureId) ?? [],
				),
			})),
		}));
}

/** New ones start hidden, so they can be filled first. */
export async function addCollection(app: TLibraryApp, name: string) {
	const db = await libraryDb();
	const [{ id }] = await db
		.insert(collections)
		.values({ app, name, hidden: true, position: last(collections) })
		.returning({ id: collections.id });
	return { id };
}

export async function changeCollection(
	id: number,
	change: z.output<typeof collectionChange>,
) {
	if (Object.keys(change).length === 0) return;
	const db = await libraryDb();
	const { rowsAffected } = await db
		.update(collections)
		.set(change)
		.where(eq(collections.id, id));
	if (rowsAffected === 0) throw new RequestError(404, GONE);
}

/** Its packs go too. The pictures stay in the library. */
export async function deleteCollection(id: number) {
	const db = await libraryDb();
	await db.delete(collections).where(eq(collections.id, id));
}

/** From then on the copy is on its own: changes to one don't reach the other. */
export async function copyCollection(id: number, app: TLibraryApp) {
	const db = await libraryDb();
	const [[source], sourcePacks] = await db.batch([
		db.select().from(collections).where(eq(collections.id, id)),
		db
			.select()
			.from(packs)
			.where(eq(packs.collectionId, id))
			.orderBy(asc(packs.position)),
	]);
	if (!source) throw new RequestError(404, GONE);
	const copy = await addCollection(app, source.name);
	try {
		for (const pack of sourcePacks) {
			const [{ id: packId }] = await db
				.insert(packs)
				.values({
					collectionId: copy.id,
					name: pack.name,
					hidden: pack.hidden,
					position: last(packs),
				})
				.returning({ id: packs.id });
			await db.run(
				sql`INSERT INTO pack_pictures (pack_id, picture_id, position)
					SELECT ${packId}, picture_id, position
					FROM pack_pictures WHERE pack_id = ${pack.id}`,
			);
		}
	} catch (err) {
		await deleteCollection(copy.id);
		throw err;
	}
	return copy;
}

export async function orderCollections(app: TLibraryApp, ids: number[]) {
	if (ids.length === 0) return;
	const db = await libraryDb();
	const [first, ...rest] = ids.map((id, position) =>
		db
			.update(collections)
			.set({ position })
			.where(sql`${collections.id} = ${id} AND ${collections.app} = ${app}`),
	);
	await db.batch([first, ...rest]);
}

/** Pictures in the trash keep their place in a pack, after the others. */
async function setPackPictures(packId: number, pictureIds: number[]) {
	const db = await libraryDb();
	const [found, trashed] = await db.batch([
		db
			.select({ id: pictures.id })
			.from(pictures)
			.where(inArray(pictures.id, pictureIds)),
		db
			.select({ id: pictures.id })
			.from(packPictures)
			.innerJoin(pictures, eq(pictures.id, packPictures.pictureId))
			.where(
				sql`${packPictures.packId} = ${packId} AND ${pictures.trashedAt} IS NOT NULL`,
			)
			.orderBy(asc(packPictures.position)),
	]);
	if (found.length < pictureIds.length) {
		throw new RequestError(409, "One of the pictures isn't there anymore");
	}
	const all = new Set([...pictureIds, ...trashed.map(({ id }) => id)]);
	await db.batch([
		db.delete(packPictures).where(eq(packPictures.packId, packId)),
		...[...all].map((pictureId, position) =>
			db.insert(packPictures).values({ packId, pictureId, position }),
		),
	]);
}

async function checkCollection(id: number) {
	const db = await libraryDb();
	const [found] = await db
		.select({ id: collections.id })
		.from(collections)
		.where(eq(collections.id, id));
	if (!found) throw new RequestError(404, GONE);
}

export async function addPack(
	collectionId: number,
	name: string,
	pictureIds: number[],
) {
	const db = await libraryDb();
	await checkCollection(collectionId);
	const [{ id }] = await db
		.insert(packs)
		.values({ collectionId, name, hidden: true, position: last(packs) })
		.returning({ id: packs.id });
	try {
		await setPackPictures(id, pictureIds);
	} catch (err) {
		await deletePack(id);
		throw err;
	}
	return { id };
}

export async function changePack(
	id: number,
	{ pictureIds, ...change }: z.output<typeof packChange>,
) {
	const db = await libraryDb();
	const [pack] = await db.select().from(packs).where(eq(packs.id, id));
	if (!pack) throw new RequestError(404, GONE);
	if (change.collectionId) await checkCollection(change.collectionId);
	if (pictureIds) await setPackPictures(id, pictureIds);

	const isMoved =
		change.collectionId && change.collectionId !== pack.collectionId;
	if (Object.keys(change).length > 0) {
		await db
			.update(packs)
			.set({ ...change, ...(isMoved && { position: last(packs) }) })
			.where(eq(packs.id, id));
	}
}

export async function deletePack(id: number) {
	const db = await libraryDb();
	await db.delete(packs).where(eq(packs.id, id));
}

export async function orderPacks(collectionId: number, ids: number[]) {
	if (ids.length === 0) return;
	const db = await libraryDb();
	const [first, ...rest] = ids.map((id, position) =>
		db
			.update(packs)
			.set({ position })
			.where(
				sql`${packs.id} = ${id} AND ${packs.collectionId} = ${collectionId}`,
			),
	);
	await db.batch([first, ...rest]);
}
