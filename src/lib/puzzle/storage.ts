import type { TPuzzle, TTray } from "./game";
import { isHexColor, LEGACY_TRAY_COLORS, MAX_TRAY_NAME } from "./trays";

const PROGRESS_KEY_PREFIX = "puzzle-progress-";
const VERSION = 1;

const isNumber = (value: unknown): value is number =>
	typeof value === "number" && Number.isFinite(value);

const round = (value: number) => Math.round(value * 100) / 100;

export function serializePuzzle(puzzle: TPuzzle): string {
	const { seed, grid, table, groups, trays, elapsedMs } = puzzle;
	return JSON.stringify({
		version: VERSION,
		seed,
		grid,
		table,
		groups: groups.map((g) => [round(g.x), round(g.y), g.pieces]),
		trays: trays.map((tray) => ({
			...tray,
			x: round(tray.x),
			y: round(tray.y),
			width: round(tray.width),
			height: round(tray.height),
			pin: tray.pin && {
				x: round(tray.pin.x),
				y: round(tray.pin.y),
				// Can be well below 1, so it needs more digits
				scale: Number(tray.pin.scale.toPrecision(6)),
			},
		})),
		elapsedMs: Math.round(elapsedMs),
	});
}

/**
 * Damaged trays are dropped, not worth losing the puzzle over: their pieces
 * are just loose then. Saves from before there were trays have none.
 */
function parseTrays(saved: unknown): TTray[] {
	if (!Array.isArray(saved)) return [];
	const ids = new Set<number>();
	return saved.flatMap((tray) => {
		const { id, name, wide, linedUp, fixed, x, y, width, height } = tray ?? {};
		const color = isNumber(tray?.color)
			? LEGACY_TRAY_COLORS[tray.color]
			: tray?.color;
		if (
			![id, x, y, width, height].every(isNumber) ||
			typeof name !== "string" ||
			!isHexColor(color) ||
			ids.has(id)
		) {
			return [];
		}
		ids.add(id);
		const { pin } = tray;
		const isPinned =
			[pin?.x, pin?.y, pin?.scale].every(isNumber) && pin.scale > 0;
		return {
			id,
			name: name.slice(0, MAX_TRAY_NAME),
			color,
			wide: wide === true,
			linedUp: linedUp === true,
			fixed: fixed === true,
			x,
			y,
			width,
			height,
			pin: isPinned ? { x: pin.x, y: pin.y, scale: pin.scale } : null,
		};
	});
}

/** Rebuilds a saved puzzle, or null if it's damaged or for a different image size. */
export function parsePuzzle(
	raw: string,
	size: { width: number; height: number },
): TPuzzle | null {
	try {
		const { version, seed, grid, table, groups, trays, elapsedMs } =
			JSON.parse(raw);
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
			trays: parseTrays(trays),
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
