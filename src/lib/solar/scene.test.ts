import { describe, expect, it } from "vitest";
import solarData from "#/data/solar-bodies.json";
import { groupBodies, planetsByDistance, type TSolarBody } from "./bodies";
import {
	apply,
	createProjector,
	DEFAULT_CAMERA,
	DEFAULT_SOLAR_SETTINGS,
	mul,
	orbitCamera,
	placeBody,
	projectSegment,
	rotY,
	rotZ,
	type TMat3,
	type TVec3,
	zoomCamera,
} from "./scene";

const bodies = solarData.bodies as TSolarBody[];
const W = 1400;
const H = 750;
const close = (a: TVec3, b: TVec3) => {
	for (let i = 0; i < 3; i++) expect(a[i]).toBeCloseTo(b[i], 6);
};

describe("solar data snapshot", () => {
	it("has the eight planets in order", () => {
		expect(planetsByDistance(bodies).map((b) => b.englishName)).toEqual([
			"Mercury",
			"Venus",
			"Earth",
			"Mars",
			"Jupiter",
			"Saturn",
			"Uranus",
			"Neptune",
		]);
	});

	it("puts every body in a group", () => {
		const grouped = groupBodies(bodies).flatMap((g) => g.bodies);
		expect(grouped).toHaveLength(bodies.length);
	});
});

describe("scene math", () => {
	it("rotates like p5 (y down)", () => {
		// p5 rotateY(90°) takes +z to +x.
		close(apply(rotY(Math.PI / 2), [0, 0, 1]), [1, 0, 0]);
		// p5 rotateZ(90°) takes +x to +y.
		close(apply(rotZ(Math.PI / 2), [1, 0, 0]), [0, 1, 0]);
		const m: TMat3 = mul(rotY(0.3), rotY(-0.3));
		close(apply(m, [1, 2, 3]), [1, 2, 3]);
	});

	it("uses p5's default camera", () => {
		const proj = createProjector(DEFAULT_CAMERA, W, H);
		expect(proj.eyeDistance).toBeCloseTo(H / 2 / Math.tan(Math.PI / 6));
		expect(proj.project([0, 0, 0])).toMatchObject({ x: W / 2, y: H / 2 });
		// On the z=0 plane one world unit is one pixel, as in p5.
		expect(proj.project([100, 0, 0])?.x).toBeCloseTo(W / 2 + 100);
		// Points behind the near plane are culled.
		expect(proj.project([0, 0, proj.eyeDistance])).toBeNull();
	});

	it("places a planet on its orbit from the time", () => {
		const earth = bodies.find((b) => b.id === "terre") as TSolarBody;
		const start = placeBody(earth, 0, DEFAULT_SOLAR_SETTINGS, W);
		close(start.position, [0, 0, start.orbitRadius]);
		// A quarter of Earth's year later it's a quarter turn round (in degrees, like p5).
		const later = placeBody(
			earth,
			earth.sideralOrbit * 90,
			DEFAULT_SOLAR_SETTINGS,
			W,
		);
		close(later.position, [later.orbitRadius, 0, 0]);
		expect(start.size).toBeCloseTo(earth.equaRadius * 0.0008);
	});

	it("doesn't produce NaN for bodies with no orbital period", () => {
		const still = bodies.find((b) => !b.sideralOrbit) as TSolarBody;
		const place = placeBody(still, 1000, DEFAULT_SOLAR_SETTINGS, W);
		expect(place.position.every(Number.isFinite)).toBe(true);
	});

	it("clips line segments to the near plane", () => {
		const proj = createProjector(DEFAULT_CAMERA, W, H);
		const seg = projectSegment(proj, [0, 0, 0], [0, 0, proj.eyeDistance * 2]);
		expect(seg?.layer).toBe("front");
		expect(Number.isFinite(seg?.to[1])).toBe(true);
		expect(projectSegment(proj, [0, 0, -10], [0, 0, -500])?.layer).toBe("back");
	});

	it("clamps camera pitch and zoom", () => {
		const cam = { ...DEFAULT_CAMERA };
		orbitCamera(cam, 0, 100_000, 500);
		expect(cam.pitch).toBeLessThan(Math.PI / 2);
		zoomCamera(cam, 1e-9);
		expect(cam.zoom).toBeGreaterThan(0);
	});
});
