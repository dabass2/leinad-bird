import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { pictureInput } from "../input";
import { checkSameSite, isSignedIn, signIn } from "./auth.server";
import {
	addCollection,
	addPack,
	changeCollection,
	changePack,
	copyCollection,
	deleteCollection,
	listCollections,
	orderPacks,
} from "./collections.server";
import { convertUpload } from "./convert.server";
import {
	addPicture,
	changePicture,
	deleteForGood,
	getPicture,
	listPictures,
	listTags,
	readPictureFile,
	swapFile,
	trimPicture,
} from "./pictures.server";

// Tested by itself, in starter.test.ts
vi.mock("./starter.server", () => ({ addStarterPictures: async () => {} }));

const folder = mkdtempSync(join(tmpdir(), "library-"));
beforeAll(() => vi.stubEnv("DATA_DIR", folder));
afterAll(() => {
	vi.unstubAllEnvs();
	rmSync(folder, { recursive: true });
});

const image = (width: number, height: number) =>
	sharp({ create: { width, height, channels: 3, background: "teal" } });
const jpeg = (width: number, height: number) =>
	image(width, height).jpeg().toBuffer();
const add = async (title: string, tags: string[] = []) =>
	addPicture(await jpeg(800, 600), pictureInput.parse({ title, tags }));
const filesOf = (id: number) =>
	readdirSync(join(folder, "pictures")).filter((name) =>
		name.startsWith(`${id}-`),
	);

describe("converting", () => {
	it("limits the size, but never enlarges", async () => {
		const large = await convertUpload(await jpeg(7000, 3500));
		expect(large).toMatchObject({ width: 6000, height: 3000 });
		const small = await sharp(large.copies.small).metadata();
		expect(small).toMatchObject({ width: 640, height: 320, format: "webp" });
		expect(await convertUpload(await jpeg(300, 200))).toMatchObject({
			width: 300,
			height: 200,
		});
	});

	it("turns photos the right way up", async () => {
		const sideways = await image(400, 200)
			.withMetadata({ orientation: 6 })
			.jpeg()
			.toBuffer();
		expect(await convertUpload(sideways)).toMatchObject({
			width: 200,
			height: 400,
		});
	});

	it("refuses other files, and carries on after one", async () => {
		await expect(convertUpload(Buffer.from("hello"))).rejects.toMatchObject({
			status: 415,
		});
		await expect(
			convertUpload(Buffer.from("<svg width='9' height='9'/>")),
		).rejects.toMatchObject({ status: 415 });
		await convertUpload(await jpeg(10, 10));
	});
});

describe("pictures", () => {
	it("treats tags that differ in capitals as one, and drops unused ones", async () => {
		const first = await add("One", ["Monet", "boats"]);
		const second = await add("Two", ["monet"]);
		expect(second.tags).toEqual(["Monet"]);
		expect(await listTags()).toEqual([
			{ name: "boats", count: 1 },
			{ name: "Monet", count: 2 },
		]);
		await changePicture(first.id, { tags: ["Monet"] });
		expect(await listTags()).toEqual([{ name: "Monet", count: 2 }]);
	});

	it("gives new files a new address and removes the old ones", async () => {
		const { id, fullUrl } = await add("Trimmed");
		const trimmed = await trimPicture(id, {
			top: 0,
			right: 0.25,
			bottom: 0.5,
			left: 0.25,
		});
		expect(trimmed).toMatchObject({ width: 400, height: 300 });
		expect(trimmed.fullUrl).not.toBe(fullUrl);
		expect(filesOf(id)).toHaveLength(2);
		const { file } = await readPictureFile(id, "full");
		expect(await sharp(file).metadata()).toMatchObject({ width: 400 });
	});

	it("asks before swapping in another shape", async () => {
		const { id } = await add("Swapped");
		const other = await jpeg(500, 500);
		await expect(swapFile(id, other, false)).rejects.toMatchObject({
			code: "other-shape",
		});
		expect((await getPicture(id)).width).toBe(800);
		expect((await swapFile(id, other, true)).width).toBe(500);
		const better = await swapFile(id, await jpeg(1000, 1000), false);
		expect(better.width).toBe(1000);
	});

	it("keeps what progress is saved under, unless the shape changes", async () => {
		const { id, puzzle } = await add("Played");
		expect(puzzle).toMatchObject({ width: 1600, height: 1200 });
		const better = await swapFile(id, await jpeg(1201, 900), false);
		expect(better.puzzle).toEqual(puzzle);
		const other = await swapFile(id, await jpeg(500, 1000), true);
		expect(other.puzzle).toMatchObject({ width: 800, height: 1600 });
		expect(other.puzzle.id).not.toBe(puzzle.id);
	});

	it("deletes for good only from the trash, files included", async () => {
		const { id } = await add("Gone", ["only here"]);
		await expect(deleteForGood([id])).rejects.toMatchObject({ status: 409 });
		await changePicture(id, { inTrash: true });
		await deleteForGood([id]);
		expect(filesOf(id)).toEqual([]);
		expect((await listPictures()).some((picture) => picture.id === id)).toBe(
			false,
		);
		expect((await listTags()).some(({ name }) => name === "only here")).toBe(
			false,
		);
	});
});

describe("collections", () => {
	const packsOf = async (id: number, app: "puzzle" | "paint" = "puzzle") =>
		(await listCollections(app, true)).find(
			(collection) => collection.id === id,
		)?.packs;

	it("starts hidden, and leaves hidden packs out for visitors", async () => {
		const { id } = await addCollection("puzzle", "Hidden");
		await addPack(id, "Pack", []);
		const visible = async () =>
			(await listCollections("puzzle", false)).find((found) => found.id === id);
		expect(await visible()).toBeUndefined();
		await changeCollection(id, { hidden: false });
		expect(await visible()).toMatchObject({ packs: [] });
	});

	it("keeps pictures in order, and the place of ones in the trash", async () => {
		const [a, b, c] = [await add("A"), await add("B"), await add("C")];
		const { id } = await addCollection("puzzle", "Ordered");
		const pack = await addPack(id, "Pack", [c.id, a.id, b.id]);
		const titles = async () =>
			(await packsOf(id))?.[0].pictures.map(({ title }) => title);
		expect(await titles()).toEqual(["C", "A", "B"]);

		await changePicture(a.id, { inTrash: true });
		expect(await titles()).toEqual(["C", "B"]);
		await changePack(pack.id, { pictureIds: [b.id, c.id] });
		await changePicture(a.id, { inTrash: false });
		expect(await titles()).toEqual(["B", "C", "A"]);
	});

	it("copies to the other app, where changes stay apart", async () => {
		const { id: pictureId } = await add("Shared");
		const { id } = await addCollection("puzzle", "Copied");
		const pack = await addPack(id, "Pack", [pictureId]);
		const copy = await copyCollection(id, "paint");
		await changePack(pack.id, { name: "Renamed", pictureIds: [] });
		expect(await packsOf(copy.id, "paint")).toMatchObject([
			{ name: "Pack", pictures: [{ title: "Shared" }] },
		]);
	});

	it("reorders and moves packs", async () => {
		const { id } = await addCollection("puzzle", "From");
		const other = await addCollection("puzzle", "To");
		const first = await addPack(id, "First", []);
		const second = await addPack(id, "Second", []);
		await orderPacks(id, [second.id, first.id]);
		expect((await packsOf(id))?.map(({ name }) => name)).toEqual([
			"Second",
			"First",
		]);
		await changePack(second.id, { collectionId: other.id });
		expect(await packsOf(id)).toHaveLength(1);
		expect(await packsOf(other.id)).toHaveLength(1);
	});

	it("deletes packs along with a collection, but no pictures", async () => {
		const { id: pictureId } = await add("Kept");
		const { id } = await addCollection("puzzle", "Deleted");
		const pack = await addPack(id, "Pack", [pictureId]);
		await deleteCollection(id);
		await expect(changePack(pack.id, { name: "x" })).rejects.toMatchObject({
			status: 404,
		});
		expect((await getPicture(pictureId)).title).toBe("Kept");
	});
});

describe("signing in", () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.stubEnv("MANAGE_PASSWORD", "right");
	});
	const url = "http://localhost:3000/api/session";
	const withCookie = (cookie: string) =>
		new Request(url, { headers: { cookie: cookie.split(";")[0] } });

	it("needs a password on the server", () => {
		vi.stubEnv("MANAGE_PASSWORD", "");
		expect(() => signIn(new Request(url), "")).toThrow();
	});

	it("lasts 30 days, or until the password changes", () => {
		vi.useFakeTimers();
		const cookie = signIn(new Request(url), "right");
		expect(isSignedIn(withCookie(cookie))).toBe(true);
		expect(isSignedIn(withCookie(cookie.replace("=1", "=2")))).toBe(false);
		vi.stubEnv("MANAGE_PASSWORD", "changed");
		expect(isSignedIn(withCookie(cookie))).toBe(false);
		vi.stubEnv("MANAGE_PASSWORD", "right");
		vi.advanceTimersByTime(31 * 24 * 60 * 60 * 1000);
		expect(isSignedIn(withCookie(cookie))).toBe(false);
	});

	it("slows down guessing, even with the right one", () => {
		vi.useFakeTimers();
		const guess = (password: string) => () =>
			signIn(new Request(url), password);
		for (let i = 0; i < 4; i++) expect(guess("wrong")).toThrow("Wrong");
		expect(guess("right")).toThrow("Too many");
		vi.advanceTimersByTime(3000);
		expect(guess("right")).not.toThrow();
	});

	it("refuses changes sent from other sites", () => {
		const from = (headers: Record<string, string>) => () =>
			checkSameSite({ headers: new Headers(headers) } as Request);
		const host = "leinad.dev";
		expect(from({ host, origin: "https://leinad.dev" })).not.toThrow();
		expect(from({ host, origin: "https://evil.example" })).toThrow();
		expect(from({ host, origin: "null" })).toThrow();
		expect(from({ host, "sec-fetch-site": "cross-site" })).toThrow();
	});
});
