import type { TGroup, TPuzzle, TRect, TTray } from "./game";
import type { TCamera } from "./renderer";
import { createTray, growTable, keepInside, trayOf } from "./trays";

/**
 * Pinned trays stay where they are on the screen while the table moves. So that
 * everything else about trays works just the same, a pinned one still has a
 * place in table units, with its pieces, only far off the table where nothing
 * else ever is. It's drawn with a camera of its own, which shows that place.
 */
const PARKING = { x: -100_000, step: 40_000 };

/** Height of the bar on top of a pinned tray, in CSS px */
export const PIN_BAR = 36;
/** Kept clear between pinned trays and the edges of the screen, in CSS px */
export const PIN_GAP = 12;
/** How small a pinned tray can get, in CSS px: its buttons still need to fit */
export const PIN_MIN = { width: 96, height: 56 };

type TView = { width: number; height: number };

const isParked = ({ x }: { x: number }) => x < PARKING.x / 2;

/** What shows a pinned tray's place at its spot on the screen. */
export function pinCamera(tray: TTray): TCamera | null {
	const { pin } = tray;
	if (!pin) return null;
	return {
		x: pin.x - tray.x * pin.scale,
		y: pin.y - tray.y * pin.scale,
		scale: pin.scale,
	};
}

/** The pinned tray a group is in. Much quicker than `trayOf` for all others. */
export const pinnedTrayOf = (puzzle: TPuzzle, group: TGroup) =>
	isParked(group) ? trayOf(puzzle, group) : null;

/** Where a pinned tray is on the screen, without its bar. */
export function pinnedRect({ pin, width, height }: TTray): TRect | null {
	return (
		pin && {
			x: pin.x,
			y: pin.y,
			width: width * pin.scale,
			height: height * pin.scale,
		}
	);
}

function freeSpot(puzzle: TPuzzle) {
	const taken = new Set(puzzle.trays.filter((t) => t.pin).map((t) => t.y));
	let y = 0;
	while (taken.has(y)) y += PARKING.step;
	return { x: PARKING.x, y };
}

/** Moves a tray's place along with the pieces that are in it. */
function moveTo(puzzle: TPuzzle, tray: TTray, x: number, y: number) {
	const held = puzzle.groups.filter((group) => trayOf(puzzle, group) === tray);
	for (const group of held) {
		group.x += x - tray.x;
		group.y += y - tray.y;
	}
	tray.x = x;
	tray.y = y;
}

/** Holds a tray at the spot on the screen where it is now. */
export function pinTray(puzzle: TPuzzle, tray: TTray, camera: TCamera) {
	if (tray.pin) return;
	const { scale } = camera;
	const pin = {
		x: tray.x * scale + camera.x,
		y: tray.y * scale + camera.y,
		scale,
	};
	const { x, y } = freeSpot(puzzle);
	moveTo(puzzle, tray, x, y);
	tray.pin = pin;
	// The rest stay put too, rather than closing the gap
	for (const other of puzzle.trays) other.fixed = true;
}

/** Lays a pinned tray on the table, right below where it was on the screen. */
export function unpinTray(puzzle: TPuzzle, tray: TTray, camera: TCamera) {
	const { pin } = tray;
	if (!pin) return;
	moveTo(
		puzzle,
		tray,
		(pin.x - camera.x) / camera.scale,
		(pin.y - camera.y) / camera.scale,
	);
	tray.pin = null;
	for (const other of puzzle.trays) other.fixed = true;
	growTable(puzzle, tray);
}

/** Moves a pinned tray back on the screen, and shrinks it if it can't fit. */
export function keepOnScreen(puzzle: TPuzzle, tray: TTray, view: TView) {
	const { pin } = tray;
	if (!pin) return;
	const maxWidth = Math.max(PIN_MIN.width, view.width - PIN_GAP * 2);
	const maxHeight = Math.max(
		PIN_MIN.height,
		view.height - PIN_BAR - PIN_GAP * 2,
	);
	const width = Math.min(tray.width * pin.scale, maxWidth);
	const height = Math.min(tray.height * pin.scale, maxHeight);
	const between = (value: number, min: number, max: number) =>
		Math.max(min, Math.min(value, max));
	pin.x = between(pin.x, PIN_GAP, view.width - PIN_GAP - width);
	pin.y = between(pin.y, PIN_GAP + PIN_BAR, view.height - PIN_GAP - height);
	const isTooBig =
		width < tray.width * pin.scale - 0.5 ||
		height < tray.height * pin.scale - 0.5;
	if (!isTooBig) return;
	const held = puzzle.groups.filter((group) => trayOf(puzzle, group) === tray);
	tray.width = width / pin.scale;
	tray.height = height / pin.scale;
	for (const group of held) keepInside(puzzle.grid, group, tray);
}

/** Adds an empty tray, pinned in the first free place along the bottom. */
export function addPinnedTray(
	puzzle: TPuzzle,
	view: TView,
	scale: number,
	/** Kept clear in the bottom right corner */
	corner: TView,
): TTray {
	const width = Math.min(200, (view.width - PIN_GAP * 3) / 2);
	const height = Math.min(116, view.height * 0.2);
	const taken = puzzle.trays.flatMap((tray) => pinnedRect(tray) ?? []);
	const spots: { x: number; y: number }[] = [];
	const stepY = height + PIN_BAR + PIN_GAP;
	const top = PIN_BAR + PIN_GAP;
	for (let y = view.height - PIN_GAP - height; y >= top; y -= stepY) {
		for (let x = PIN_GAP; x + width <= view.width; x += width + PIN_GAP) {
			const isInCorner =
				x + width > view.width - corner.width &&
				y + height > view.height - corner.height;
			if (!isInCorner) spots.push({ x, y });
		}
	}
	const isFree = (spot: { x: number; y: number }) =>
		taken.every(
			(other) =>
				spot.x + width <= other.x ||
				other.x + other.width <= spot.x ||
				spot.y + height <= other.y - PIN_BAR ||
				other.y + other.height <= spot.y - PIN_BAR,
		);
	const spot = spots.find(isFree) ?? {
		// All taken, so each goes a little over the one before
		x: PIN_GAP + (taken.length % 8) * 24,
		y: top + (taken.length % 8) * 24,
	};
	const tray = createTray(puzzle);
	Object.assign(tray, freeSpot(puzzle), {
		width: width / scale,
		height: height / scale,
		fixed: true,
		pin: { ...spot, scale },
	});
	puzzle.trays.push(tray);
	return tray;
}
