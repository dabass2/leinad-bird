import { describe, expect, it } from "vitest";
import { artColors } from "./artColors";
import { PUZZLE_IMAGES } from "./images";

function luminance(hex: string) {
	const [r, g, b] = [1, 3, 5].map((at) => {
		const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
		return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const contrast = (light: string, dark: string) =>
	(luminance(light) + 0.05) / (luminance(dark) + 0.05);

describe("artColors", () => {
	it("keeps text readable on every painting's colour, in both themes", () => {
		for (const { id, color } of PUZZLE_IMAGES) {
			for (const theme of ["light", "dark"] as const) {
				const { ground, well } = artColors(color, theme);
				// --sea-ink-soft in .puzzle-art, the faintest text there is
				expect(contrast("#ece7d3", ground), id).toBeGreaterThan(4.5);
				expect(contrast("#ece7d3", well), id).toBeGreaterThan(4.5);
			}
		}
	});

	it("makes the board stand out from the table", () => {
		for (const { color } of PUZZLE_IMAGES) {
			const { ground, well } = artColors(color, "light");
			expect(luminance(well)).toBeLessThan(luminance(ground));
		}
	});
});
