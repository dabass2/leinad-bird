// Snapshot every body from the Solar System OpenData API into
// src/data/solar-bodies.json, which drives the /solar page.
//
// The API needs a (free) key: https://api.le-systeme-solaire.net/en/
// Swagger: https://api.le-systeme-solaire.net/swagger/
//
//   SOLAR_API_KEY=... node scripts/fetch-solar-bodies.mjs
//
// Pass a path to a response you already downloaded to reformat it instead of
// calling the API:
//
//   node scripts/fetch-solar-bodies.mjs ./bodies.json
import { readFile, writeFile } from "node:fs/promises";

const API_URL = "https://api.le-systeme-solaire.net/rest/bodies";
const OUT = new URL("../src/data/solar-bodies.json", import.meta.url);

async function load() {
	const fromFile = process.argv[2];
	if (fromFile) return JSON.parse(await readFile(fromFile, "utf8"));

	const key = process.env.SOLAR_API_KEY;
	if (!key) {
		console.error("Set SOLAR_API_KEY (or pass a saved response path).");
		process.exit(1);
	}
	const res = await fetch(API_URL, {
		headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
	});
	if (!res.ok) {
		console.error(`${API_URL} -> ${res.status} ${await res.text()}`);
		process.exit(1);
	}
	return res.json();
}

const { bodies } = await load();
if (!Array.isArray(bodies) || bodies.length === 0) {
	console.error("Response had no bodies.");
	process.exit(1);
}

// Stable order and one body per line keeps refreshes reviewable as diffs.
bodies.sort((a, b) => a.id.localeCompare(b.id));
const json = `{"bodies":[\n${bodies.map((b) => JSON.stringify(b)).join(",\n")}\n]}\n`;
await writeFile(OUT, json);
console.log(`Wrote ${bodies.length} bodies to ${OUT.pathname}`);
