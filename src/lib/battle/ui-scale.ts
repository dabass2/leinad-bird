/**
 * The UI scale (ADR 0013): one factor that multiplies everything sized in
 * screen pixels, like Minecraft's GUI Scale. "auto" picks a step from the
 * window size; the player can choose a step instead.
 */

export const UI_SCALE_STEPS = [
	0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3,
] as const;

export type UiScaleSetting = "auto" | number;

/** The layout the HUD is designed for at scale 1, in CSS pixels. */
export const REFERENCE_SIZE = { width: 1600, height: 900 } as const;

/**
 * The largest step at which the reference layout fits the window, or the
 * smallest step if even that doesn't fit.
 */
export function autoUiScale(width: number, height: number): number {
	const fits = Math.min(
		width / REFERENCE_SIZE.width,
		height / REFERENCE_SIZE.height,
	);
	let best: number = UI_SCALE_STEPS[0];
	for (const step of UI_SCALE_STEPS) if (step <= fits) best = step;
	return best;
}

/** The scale to use for a setting and window size. */
export function resolveUiScale(
	setting: UiScaleSetting,
	width: number,
	height: number,
): number {
	return setting === "auto" ? autoUiScale(width, height) : setting;
}

const STORAGE_KEY = "battle-ui-scale";

/** The player's saved setting, or "auto". Never throws. */
export function loadUiScaleSetting(): UiScaleSetting {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		const n = Number(raw);
		return (UI_SCALE_STEPS as readonly number[]).includes(n) ? n : "auto";
	} catch {
		return "auto";
	}
}

export function saveUiScaleSetting(setting: UiScaleSetting) {
	try {
		localStorage.setItem(STORAGE_KEY, String(setting));
	} catch {
		// Storage unavailable: the setting just won't be remembered.
	}
}
