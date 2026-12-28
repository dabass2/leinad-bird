import { describe, expect, it } from "vitest";
import { PADS, renderPad, VARIANTS } from "./pads";

const RATE = 44100;

describe("asmr pads", () => {
	it("gives every pad its own key", () => {
		expect(new Set(PADS.map((pad) => pad.key)).size).toBe(PADS.length);
	});

	it.each(
		PADS.map((pad, index) => [pad.id, index] as const),
	)("renders %s cleanly", (_, index) => {
		const takes = Array.from({ length: VARIANTS }, (_, v) =>
			renderPad(index, v, RATE),
		);
		for (const samples of takes) {
			const peak = samples.reduce((max, s) => Math.max(max, Math.abs(s)), 0);
			expect(peak).toBeGreaterThan(0.05);
			expect(peak).toBeLessThanOrEqual(0.851);
			expect(samples.every(Number.isFinite)).toBe(true);

			// It has died away by the end, so the fade isn't cutting it off
			const tail = samples.slice(-Math.floor(RATE * 0.04));
			const tailPeak = tail.reduce((m, s) => Math.max(m, Math.abs(s)), 0);
			expect(tailPeak).toBeLessThan(peak * 0.1);
		}
		expect(takes[0]).not.toEqual(takes[1]);
	});
});
