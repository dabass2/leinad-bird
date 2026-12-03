import { describe, expect, it } from "vitest";
import { autoUiScale, resolveUiScale } from "./ui-scale";

describe("UI scale", () => {
	it("auto picks the largest step where the reference layout fits", () => {
		expect(autoUiScale(1600, 900)).toBe(1);
		// 1.2x the reference: the largest step that fits is 1.
		expect(autoUiScale(1920, 1080)).toBe(1);
		expect(autoUiScale(2560, 1440)).toBe(1.5);
		// 2.4x the reference: 2, since 2.5 wouldn't fit.
		expect(autoUiScale(3840, 2160)).toBe(2);
		expect(autoUiScale(1280, 720)).toBe(0.75);
	});

	it("is limited by the tighter side, so ultrawides don't go oversized", () => {
		// 21:9 at 1440 tall: the height decides.
		expect(autoUiScale(3440, 1440)).toBe(1.5);
	});

	it("never goes below the smallest step", () => {
		expect(autoUiScale(390, 844)).toBe(0.5);
	});

	it("a chosen step is used as is", () => {
		expect(resolveUiScale(2, 1280, 720)).toBe(2);
		expect(resolveUiScale("auto", 1600, 900)).toBe(1);
	});
});
