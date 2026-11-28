import { describe, expect, it } from "vitest";
import solarData from "#/data/solar-bodies.json";
import { groupBodies, planetsByDistance, type TSolarBody } from "./bodies";
import {
	BODY_SCALE,
	bodyPosition,
	bodyRadius,
	KM_PER_AU,
	orbitAngle,
	orbitRadius,
	sunRadius,
} from "./scene";

const bodies = solarData.bodies as TSolarBody[];
const byId = new Map(bodies.map((b) => [b.id, b]));
const get = (id: string) => byId.get(id) as TSolarBody;
const planets = planetsByDistance(bodies);

describe("solar data snapshot", () => {
	it("has the eight planets in order", () => {
		expect(planets.map((b) => b.englishName)).toEqual([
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

describe("real scale", () => {
	it("puts planets at their real distances in AU", () => {
		expect(orbitRadius(get("terre"), byId)).toBeCloseTo(1, 2);
		expect(orbitRadius(get("jupiter"), byId)).toBeCloseTo(5.2, 1);
		expect(orbitRadius(get("neptune"), byId)).toBeCloseTo(30.1, 1);
		// Ratios are real, not squeezed onto the screen.
		const ratio =
			orbitRadius(get("neptune"), byId) / orbitRadius(get("mercure"), byId);
		expect(ratio).toBeCloseTo(4_498_396_441 / 57_909_227, 3);
	});

	it("enlarges every body by the same factor, sun included", () => {
		for (const body of [get("terre"), get("jupiter"), get("lune")]) {
			expect(bodyRadius(body) / (body.equaRadius / KM_PER_AU)).toBeCloseTo(
				BODY_SCALE,
			);
		}
		expect(sunRadius() / (696_342 / KM_PER_AU)).toBeCloseTo(BODY_SCALE);
		// Relative sizes stay true: Jupiter is ~11x Earth.
		expect(bodyRadius(get("jupiter")) / bodyRadius(get("terre"))).toBeCloseTo(
			get("jupiter").equaRadius / get("terre").equaRadius,
		);
	});

	it("keeps the enlarged sun inside Mercury's orbit", () => {
		expect(sunRadius()).toBeLessThan(orbitRadius(get("mercure"), byId));
	});

	it("orbits moons around their planet, scaled with the bodies", () => {
		const moon = get("lune");
		expect(orbitRadius(moon, byId)).toBeCloseTo(
			(moon.semimajorAxis / KM_PER_AU) * BODY_SCALE,
		);
		// Outside the enlarged planet, like the real Moon.
		expect(orbitRadius(moon, byId)).toBeGreaterThan(bodyRadius(get("terre")));
		const days = 123;
		const earth = bodyPosition(get("terre"), days, byId);
		const p = bodyPosition(moon, days, byId);
		const offset = Math.hypot(p.x - earth.x, p.y - earth.y, p.z - earth.z);
		expect(offset).toBeCloseTo(orbitRadius(moon, byId));
	});

	it("turns a full orbit per sidereal period", () => {
		const earth = get("terre");
		expect(orbitAngle(earth, earth.sideralOrbit)).toBeCloseTo(Math.PI * 2);
		const still = bodies.find((b) => !b.sideralOrbit) as TSolarBody;
		expect(orbitAngle(still, 1000)).toBe(0);
	});
});
