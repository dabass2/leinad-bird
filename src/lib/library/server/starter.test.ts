import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { listCollections } from "./collections.server";
import {
	changePicture,
	deleteForGood,
	listPictures,
	readPictureFile,
} from "./pictures.server";

const folder = mkdtempSync(join(tmpdir(), "starter-"));
beforeAll(() => vi.stubEnv("DATA_DIR", folder));
afterAll(() => {
	vi.unstubAllEnvs();
	rmSync(folder, { recursive: true });
});

/** What browsers have saves for, which only load if none of this changes. */
const SAVED_SIZES = {
	"great-wave": [1600, 1064],
	"wheat-field": [1600, 1266],
	"sainte-adresse": [1600, 1208],
	harvesters: [1600, 1179],
	venice: [1600, 1193],
	irises: [1600, 1269],
	matterhorn: [1170, 1600],
	oxbow: [1600, 1087],
	unicorn: [1093, 1600],
	boating: [1600, 1208],
	andes: [1600, 872],
	cypresses: [1255, 1600],
};

it("moves the old pictures in once, under the names progress is saved under", async () => {
	const pictures = await listPictures();
	expect(
		Object.fromEntries(
			pictures.map(({ puzzle: { id, width, height } }) => [
				id,
				[width, height],
			]),
		),
	).toEqual(SAVED_SIZES);

	const [met] = await listCollections("puzzle", false);
	expect(met.packs.map((pack) => pack.pictures.length)).toEqual([
		3, 4, 3, 5, 2,
	]);
	const [paint] = await listCollections("paint", false);
	expect(paint.packs.map((pack) => pack.pictures.length)).toEqual([
		3, 4, 3, 5, 2,
	]);
	const inPacks = paint.packs.flatMap((pack) => pack.pictures);
	expect(new Set(inPacks.map(({ id }) => id)).size).toBe(12);
	// Still there to go back to
	const [all] = await listCollections("paint", true);
	expect(all.packs[0]).toMatchObject({ name: "Paintings", hidden: true });
	const { file } = await readPictureFile(pictures[0].id, "small");
	expect(file.length).toBeGreaterThan(1000);

	// Deleted ones stay away the next time the server starts
	await changePicture(pictures[0].id, { inTrash: true });
	await deleteForGood([pictures[0].id]);
	vi.resetModules();
	const restarted = await import("./pictures.server");
	expect(await restarted.listPictures()).toHaveLength(11);
});

it("splits the paint pack once, unless the owner has changed it", async () => {
	const own = mkdtempSync(join(tmpdir(), "own-"));
	vi.stubEnv("DATA_DIR", own);
	/** As if the site starts for the first time since there is a split. */
	const restart = async () => {
		const client = createClient({ url: `file:${join(own, "library.db")}` });
		await client.execute("DELETE FROM done WHERE name = 'paint-packs-split'");
		client.close();
		vi.resetModules();
		return import("./collections.server");
	};
	const names = (packs: { name: string }[]) => packs.map(({ name }) => name);

	vi.resetModules();
	const first = await import("./collections.server");
	const [{ id, packs }] = await first.listCollections("paint", true);
	const [paintings, ...split] = packs;
	for (const pack of split) await first.deletePack(pack.id);
	await first.changePack(paintings.id, { hidden: false });
	await first.addPack(id, "Mine", [paintings.pictures[0].id]);

	const second = await restart();
	const [after] = await second.listCollections("paint", true);
	expect(names(after.packs)).toEqual([
		"Paintings",
		"Van Gogh",
		"By the water",
		"Mountains and valleys",
		"Fields and gardens",
		"Before 1600",
		"Mine",
	]);

	for (const pack of after.packs.slice(1, 6)) await second.deletePack(pack.id);
	await second.changePack(paintings.id, {
		hidden: false,
		pictureIds: paintings.pictures.slice(1).map((picture) => picture.id),
	});
	const third = await restart();
	const [changed] = await third.listCollections("paint", true);
	expect(names(changed.packs)).toEqual(["Paintings", "Mine"]);
	expect(changed.packs[0]).toMatchObject({ hidden: false });
	rmSync(own, { recursive: true });
}, 15_000);

it("gives pictures from before a name and size for puzzles", async () => {
	const old = mkdtempSync(join(tmpdir(), "old-"));
	vi.stubEnv("DATA_DIR", old);
	vi.resetModules();
	const { STEPS } = await import("./db.server");
	const client = createClient({ url: `file:${join(old, "library.db")}` });
	await client.executeMultiple(
		`${STEPS[0]} PRAGMA user_version = 1;
		INSERT INTO pictures VALUES
			(1, 'A', '', '', '', '', 3000, 4000, 'webp', 1, 9, NULL),
			(2, 'B', '', '', '', '', 900, 300, 'webp', 1, 9, NULL);
		INSERT INTO collections VALUES (4, 'puzzle', 'Mine', 0, 1);`,
	);
	client.close();
	const { listPictures: list } = await import("./pictures.server");
	const own = (await list()).filter(({ id }) => id <= 2);
	expect(own.map(({ puzzle }) => [puzzle.width, puzzle.height])).toEqual([
		[1600, 533],
		[1200, 1600],
	]);
	expect(own[0].puzzle.id).toMatch(/^p[0-9a-f]{12}$/);
	expect(own[0].puzzle.id).not.toBe(own[1].puzzle.id);
	const { listCollections: collectionsOf } = await import(
		"./collections.server"
	);
	expect((await collectionsOf("puzzle", true)).map(({ name }) => name)).toEqual(
		["The Met", "Mine"],
	);
	rmSync(old, { recursive: true });
});
