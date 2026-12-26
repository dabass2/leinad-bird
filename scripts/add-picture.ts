/**
 * Makes the three sizes of a picture, and prints its entry for a file in
 * src/lib/pictures/collections. See "Pictures" in the README.
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import sharp from "sharp";

/** Longest side, in pixels */
const SIZES = { thumb: 640, normal: 1600, large: 3600 };
const USAGE =
	"npm run pictures:add -- <id> <file or url> [--crop left,top,width,height] [--out folder]";

function fail(message: string): never {
	console.error(message);
	process.exit(1);
}

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		crop: { type: "string" },
		out: { type: "string", default: "pictures" },
	},
});
const [id, source] = positionals;
if (!id || !source) fail(USAGE);
if (!/^[a-z0-9-]+$/.test(id) || /-(large|thumb)$/.test(id)) {
	fail("Use only a-z, 0-9 and dashes in the id, not ending in -large or -thumb");
}
for (const folder of [values.out, "public/pictures"]) {
	// Browsers keep pictures for good, and saved puzzles depend on their size
	if (existsSync(join(folder, `${id}.webp`))) {
		fail(`${id} is already in ${folder}. A changed picture needs a new id.`);
	}
}

async function load() {
	if (!/^https?:/.test(source)) return readFile(source);
	const response = await fetch(source);
	if (!response.ok) fail(`${source} answered ${response.status}`);
	return Buffer.from(await response.arrayBuffer());
}

const original = await load();
const open = () => sharp(original, { limitInputPixels: false }).autoOrient();
let { width, height } = (await open().metadata()).autoOrient;
let crop = { left: 0, top: 0, width, height };
if (values.crop) {
	const [left, top, cropWidth, cropHeight] = values.crop.split(",").map(Number);
	crop = { left, top, width: cropWidth, height: cropHeight };
	({ width, height } = crop);
}
const longest = Math.max(width, height);
if (longest < SIZES.normal) {
	fail(`It's ${longest} pixels on its longest side, and needs ${SIZES.normal}`);
}

await mkdir(values.out, { recursive: true });
const save = (name: string, side: number, quality: number) =>
	open()
		.extract(crop)
		.resize({
			width: side,
			height: side,
			fit: "inside",
			withoutEnlargement: true,
		})
		.webp({ quality })
		.toFile(join(values.out, `${name}.webp`));

await save(`${id}-thumb`, SIZES.thumb, 80);
const normal = await save(id, SIZES.normal, 82);
const large = await save(`${id}-large`, SIZES.large, 82);
const isSharper = Math.max(large.width, large.height) > SIZES.normal;
if (!isSharper) await rm(join(values.out, `${id}-large.webp`));

const entry = {
	id,
	title: "",
	artist: "",
	date: "",
	link: "",
	width: normal.width,
	height: normal.height,
	...(isSharper && { large: { width: large.width, height: large.height } }),
};
console.log(`Saved ${id} in ${values.out}. Fill in and add to "pictures":

${JSON.stringify(entry, null, "\t")}`);
