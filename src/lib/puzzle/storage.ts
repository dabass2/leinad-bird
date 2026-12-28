import {
	countJoined,
	isComplete,
	PIECE_COUNTS,
	pieceTotal,
	type TGroup,
	type TPuzzle,
	type TTray,
} from "./game";
import { gridFor } from "./shapes";
import { isHexColor, LEGACY_TRAY_COLORS, MAX_TRAY_NAME, trayAt } from "./trays";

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
		groups: groups.map((g) => {
			const group = [round(g.x), round(g.y), g.pieces];
			return g.tray === undefined ? group : [...group, g.tray];
		}),
		// Saves without this go by where the pieces lie
		hasTrayContents: true,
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
		const {
			version,
			seed,
			grid,
			table,
			groups,
			trays: savedTrays,
			hasTrayContents,
			elapsedMs,
		} = JSON.parse(raw);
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

		const trays = parseTrays(savedTrays);
		const seen = new Set<number>();
		const parsed = (groups as [unknown, unknown, unknown[], unknown][]).map(
			([x, y, pieces, tray]): TGroup => {
				if (!isNumber(x) || !isNumber(y) || !pieces.length) {
					throw new Error("Bad group");
				}
				return {
					x,
					y,
					tray: trays.find(({ id }) => id === tray)?.id,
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

		const puzzle: TPuzzle = {
			seed,
			grid: { cols, rows, width, height },
			table: {
				x: table.x,
				y: table.y,
				width: table.width,
				height: table.height,
			},
			groups: parsed,
			trays,
			elapsedMs,
		};
		if (!hasTrayContents) {
			for (const group of parsed) group.tray = trayAt(puzzle, group)?.id;
		}
		return puzzle;
	} catch {
		return null;
	}
}

/** One picture at one size is a puzzle of its own, with its own save. */
const saveKey = (imageId: string, count: number) =>
	`${PROGRESS_KEY_PREFIX}${imageId}:${count}`;

/** How far along a puzzle is. */
export interface TProgress {
	imageId: string;
	/** Size it was started at. The pieces can be a few more or fewer */
	count: number;
	joined: number;
	total: number;
	isDone: boolean;
	/** When it was last played, or 0 if that's unknown */
	playedAt: number;
}

export interface TProgressIndex {
	/** The puzzles that have a save, last played first */
	started: TProgress[];
	/** Sizes each picture has ever been finished at, even if since restarted */
	finished: Record<string, number[]>;
}

/**
 * Sums up every save, as reading hundreds of them in full takes too long. It
 * can always be made again from the saves, other than what's been finished.
 */
const INDEX_KEY = "puzzle-index";

interface TIndex {
	saves: Record<string, Omit<TProgress, "imageId" | "count">>;
	finished: Record<string, number[]>;
}

function readIndex(): TIndex {
	try {
		const { saves, finished } = JSON.parse(
			localStorage.getItem(INDEX_KEY) ?? "{}",
		);
		return { saves: saves ?? {}, finished: finished ?? {} };
	} catch {
		return { saves: {}, finished: {} };
	}
}

function writeIndex(index: TIndex) {
	try {
		localStorage.setItem(INDEX_KEY, JSON.stringify(index));
	} catch {
		// Storage is full or blocked. The saves themselves still say it all
	}
}

function addToIndex(
	index: TIndex,
	imageId: string,
	count: number,
	puzzle: TPuzzle,
	playedAt: number,
) {
	const isDone = isComplete(puzzle);
	index.saves[`${imageId}:${count}`] = {
		joined: countJoined(puzzle),
		total: pieceTotal(puzzle),
		isDone,
		playedAt,
	};
	const finished = index.finished[imageId] ?? [];
	if (isDone && !finished.includes(count)) {
		index.finished[imageId] = [...finished, count].sort((a, b) => a - b);
	}
}

interface TSize {
	id: string;
	width: number;
	height: number;
}

/** The size on offer that a puzzle was started at, as cuts aren't always exact. */
export function countOf({ grid }: TPuzzle): number {
	const { cols, rows, width, height } = grid;
	const exact = PIECE_COUNTS.find((count) => {
		const cut = gridFor(count, width, height);
		return cut.cols === cols && cut.rows === rows;
	});
	if (exact) return exact;
	const off = (count: number) => Math.abs(Math.log(count / (cols * rows)));
	return PIECE_COUNTS.reduce<number>(
		(best, count) => (off(count) < off(best) ? count : best),
		PIECE_COUNTS[0],
	);
}

/** There used to be one save per picture. Files it under the size it has. */
function moveOldSave(image: TSize) {
	const oldKey = PROGRESS_KEY_PREFIX + image.id;
	const raw = localStorage.getItem(oldKey);
	const puzzle = raw && parsePuzzle(raw, image);
	if (!raw || !puzzle) return;
	const key = saveKey(image.id, countOf(puzzle));
	if (localStorage.getItem(key)) return;
	// Removed first, as there may not be room for two
	localStorage.removeItem(oldKey);
	try {
		localStorage.setItem(key, raw);
	} catch {
		localStorage.setItem(oldKey, raw);
	}
}

/** What has been started and finished, of the given pictures. */
export function readProgress(images: TSize[]): TProgressIndex {
	try {
		const byId = new Map(images.map((image) => [image.id, image]));
		const keys = Object.keys(localStorage).filter((key) =>
			key.startsWith(PROGRESS_KEY_PREFIX),
		);
		for (const key of keys) {
			const image = byId.get(key.slice(PROGRESS_KEY_PREFIX.length));
			if (image) moveOldSave(image);
		}
		const index = readIndex();
		const saved = new Set(
			Object.keys(localStorage).filter((key) =>
				key.startsWith(PROGRESS_KEY_PREFIX),
			),
		);
		let isChanged = false;
		const started: TProgress[] = [];
		for (const { id } of images) {
			for (const count of PIECE_COUNTS) {
				const name = `${id}:${count}`;
				const key = PROGRESS_KEY_PREFIX + name;
				if (!saved.has(key)) {
					if (index.saves[name]) isChanged = true;
					delete index.saves[name];
					continue;
				}
				if (!index.saves[name]) {
					const image = byId.get(id);
					const raw = localStorage.getItem(key);
					const puzzle = image && raw && parsePuzzle(raw, image);
					if (!puzzle) continue;
					addToIndex(index, id, count, puzzle, 0);
					isChanged = true;
				}
				started.push({ imageId: id, count, ...index.saves[name] });
			}
		}
		if (isChanged) writeIndex(index);
		started.sort((a, b) => b.playedAt - a.playedAt);
		return { started, finished: index.finished };
	} catch {
		return { started: [], finished: {} };
	}
}

export function loadProgress(image: TSize, count: number): TPuzzle | null {
	try {
		moveOldSave(image);
		const raw = localStorage.getItem(saveKey(image.id, count));
		return raw ? parsePuzzle(raw, image) : null;
	} catch {
		return null;
	}
}

/** Returns false when the browser won't store it (blocked or full storage). */
export function saveProgress(
	imageId: string,
	count: number,
	puzzle: TPuzzle,
): boolean {
	try {
		localStorage.setItem(saveKey(imageId, count), serializePuzzle(puzzle));
	} catch {
		return false;
	}
	const index = readIndex();
	addToIndex(index, imageId, count, puzzle, Date.now());
	writeIndex(index);
	return true;
}

/** Forgets a puzzle in progress, though not that it's been finished before. */
export function clearProgress(imageId: string, count: number) {
	try {
		localStorage.removeItem(saveKey(imageId, count));
		const index = readIndex();
		delete index.saves[`${imageId}:${count}`];
		writeIndex(index);
	} catch {
		// storage unavailable, so there's nothing saved to clear
	}
}
