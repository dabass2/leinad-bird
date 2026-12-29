import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { dataDir } from "./dataDir.server";

export type TCopy = "small" | "full";
export const COPIES: TCopy[] = ["small", "full"];

interface TStored {
	id: number;
	version: number;
	format: string;
}

// The only place that knows where the files are

const folder = () => join(dataDir(), "pictures");
const pathOf = ({ id, version, format }: TStored, copy: TCopy) =>
	join(folder(), `${id}-v${version}-${copy}.${format}`);

export const readCopy = (picture: TStored, copy: TCopy) =>
	readFile(pathOf(picture, copy));

export async function writeCopies(
	picture: TStored,
	copies: Record<TCopy, Buffer>,
) {
	await mkdir(folder(), { recursive: true });
	for (const copy of COPIES) {
		await writeFile(pathOf(picture, copy), copies[copy]);
	}
}

export async function deleteCopies(picture: TStored) {
	for (const copy of COPIES) {
		await rm(pathOf(picture, copy), { force: true });
	}
}
