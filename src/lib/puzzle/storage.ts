import type { TPuzzle } from "./game";

const PROGRESS_KEY_PREFIX = "puzzle-progress-";
const VERSION = 1;

const isNumber = (value: unknown): value is number =>
	typeof value === "number" && Number.isFinite(value);

const round = (value: number) => Math.round(value * 100) / 100;

export function serializePuzzle(puzzle: TPuzzle): string {
	const { seed, grid, table, groups, elapsedMs } = puzzle;
	return JSON.stringify({
		version: VERSION,
		seed,
		grid,
		table,
		groups: groups.map((g) => [round(g.x), round(g.y), g.pieces]),
		elapsedMs: Math.round(elapsedMs),
	});
}

/** Rebuilds a saved puzzle, or null if it's damaged or for a different image size. */
export function parsePuzzle(
	raw: string,
	size: { width: number; height: number },
): TPuzzle | null {
	try {
		const { version, seed, grid, table, groups, elapsedMs } = JSON.parse(raw);
		const { cols, rows, width, height } = grid;
		if (
			version !== VERSION ||
			width !== size.width ||
			height !== size.height ||
			![cols, rows].every((n) => Number.isInteger(n) && n > 0) ||
			![table.x, table.y, table.width, table.height].every(isNumber) ||
			![seed, elapsedMs].every(isNumber)
		) {
			return null;
		}

		const seen = new Set<number>();
		const parsed = (groups as [unknown, unknown, unknown[]][]).map(
			([x, y, pieces]) => {
				if (!isNumber(x) || !isNumber(y) || !pieces.length) {
					throw new Error("Bad group");
				}
				return {
					x,
					y,
					pieces: pieces.map((piece) => {
						if (
							!isNumber(piece) ||
							!Number.isInteger(piece) ||
							piece < 0 ||
							piece >= cols * rows ||
							seen.has(piece)
						) {
							throw new Error("Bad piece");
						}
						seen.add(piece);
						return piece;
					}),
				};
			},
		);
		if (seen.size !== cols * rows) return null;

		return {
			seed,
			grid: { cols, rows, width, height },
			table: {
				x: table.x,
				y: table.y,
				width: table.width,
				height: table.height,
			},
			groups: parsed,
			elapsedMs,
		};
	} catch {
		return null;
	}
}

export function loadProgress(image: {
	id: string;
	width: number;
	height: number;
}): TPuzzle | null {
	try {
		const raw = localStorage.getItem(PROGRESS_KEY_PREFIX + image.id);
		return raw ? parsePuzzle(raw, image) : null;
	} catch {
		return null;
	}
}

/** Returns false when the browser won't store it (blocked or full storage). */
export function saveProgress(imageId: string, puzzle: TPuzzle): boolean {
	try {
		localStorage.setItem(
			PROGRESS_KEY_PREFIX + imageId,
			serializePuzzle(puzzle),
		);
		return true;
	} catch {
		return false;
	}
}

export function clearProgress(imageId: string) {
	try {
		localStorage.removeItem(PROGRESS_KEY_PREFIX + imageId);
	} catch {
		// storage unavailable, so there's nothing saved to clear
	}
}
