import { describe, expect, it } from "vitest";
import solarData from "#/data/solar-bodies.json";
import type { TSolarBody } from "./bodies";
import { bandRadii, MIN_BAND_WIDTH, RINGS } from "./rings";

const byId = new Map((solarData.bodies as TSolarBody[]).map((b) => [b.id, b]));

describe("rings", () => {
	it("only belongs to real bodies, the four giant planets", () => {
		expect(Object.keys(RINGS).sort()).toEqual([
			"jupiter",
			"neptune",
			"saturne",
			"uranus",
		]);
		for (const id of Object.keys(RINGS)) expect(byId.has(id)).toBe(true);
	});

	it("sits outside each planet, innermost band first", () => {
		for (const [id, bands] of Object.entries(RINGS)) {
			const radius = byId.get(id)?.equaRadius as number;
			let lastInner = 0;
			for (const band of bands) {
				const { inner, outer } = bandRadii(band, radius);
				expect(inner).toBeGreaterThan(1);
				expect(outer).toBeGreaterThan(inner);
				expect(inner).toBeGreaterThanOrEqual(lastInner);
				lastInner = inner;
				expect(band.opacity).toBeGreaterThan(0);
				expect(band.opacity).toBeLessThanOrEqual(1);
			}
		}
	});

	it("draws kilometre-wide rings at the minimum width", () => {
		const epsilon = RINGS.uranus.find((b) => b.name === "6");
		const { inner, outer } = bandRadii(
			epsilon as (typeof RINGS.uranus)[number],
			25_559,
		);
		expect(outer - inner).toBeCloseTo(MIN_BAND_WIDTH);
	});

	it("keeps Saturn's rings inside Mimas's orbit", () => {
		const outer = Math.max(...RINGS.saturne.map((b) => b.outerKm));
		expect(outer).toBeLessThan(byId.get("mimas")?.semimajorAxis as number);
	});

	it("maps Saturn's ring texture onto the real ring radii", () => {
		const [ring] = RINGS.saturne;
		expect(ring.texture).toBe("saturn-rings");
		// Texture pixel (of 2000) where each feature was measured, vs its radius.
		const kmAt = (px: number) =>
			ring.innerKm + ((ring.outerKm - ring.innerKm) * px) / 2000;
		for (const [px, km] of [
			[110, 74_658], // C ring inner edge
			[630, 92_000], // B ring inner edge
			[1340, 117_580], // Cassini Division
			[1890, 136_775], // A ring outer edge
		]) {
			expect(Math.abs(kmAt(px) - km)).toBeLessThan(600);
		}
	});
});
