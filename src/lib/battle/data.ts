import { z } from "zod";

/**
 * Loading game data (ADR 0002). Every data file has a Zod schema next to its
 * type; the type is inferred from the schema, so the two can't drift apart,
 * and a file that doesn't match is reported with the path to the problem.
 */

export async function fetchJson(url: string): Promise<unknown> {
	const res = await fetch(url);
	if (!res.ok) throw new Error(`Couldn't load ${url} (${res.status}).`);
	return res.json();
}

/** Checks data against a schema, throwing a readable error naming `source`. */
export function parseData<S extends z.ZodType>(
	schema: S,
	data: unknown,
	source: string,
): z.output<S> {
	const result = schema.safeParse(data);
	if (!result.success) {
		throw new Error(
			`${source} has a problem:\n${z.prettifyError(result.error)}`,
		);
	}
	return result.data;
}

/** Fetches a JSON file and checks it against a schema. */
export async function loadData<S extends z.ZodType>(
	schema: S,
	url: string,
): Promise<z.output<S>> {
	return parseData(schema, await fetchJson(url), url.split("/").pop() ?? url);
}
