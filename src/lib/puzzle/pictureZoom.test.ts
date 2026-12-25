import { describe, expect, it } from "vitest";
import { movePicture, WHOLE_PICTURE } from "./pictureZoom";

describe("movePicture", () => {
	const spot = { x: 0.25, y: 0.75 };

	it("keeps the spot being zoomed on in place", () => {
		const view = movePicture(WHOLE_PICTURE, spot, spot, 4, 6);
		expect(view.zoom).toBe(4);
		expect((spot.x - view.x) / view.zoom).toBeCloseTo(spot.x);
		expect((spot.y - view.y) / view.zoom).toBeCloseTo(spot.y);
	});

	it("follows a drag, but stops at the picture's edges", () => {
		const view = { x: -1, y: -1, zoom: 3 };
		const moved = movePicture(view, spot, { x: 0.5, y: 0.5 }, 1, 6);
		expect(moved).toEqual({ x: -0.75, y: -1.25, zoom: 3 });
		const far = movePicture(view, spot, { x: 9, y: -9 }, 1, 6);
		expect(far).toEqual({ x: 0, y: -2, zoom: 3 });
	});

	it("stays between the whole picture and the closest zoom", () => {
		expect(movePicture(WHOLE_PICTURE, spot, spot, 100, 6).zoom).toBe(6);
		const out = movePicture({ x: -2, y: -1, zoom: 3 }, spot, spot, 0.01, 6);
		expect(out.zoom).toBe(1);
		expect(Math.abs(out.x) + Math.abs(out.y)).toBe(0);
	});
});
