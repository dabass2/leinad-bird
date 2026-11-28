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
	sunlightFraction,
	sunlightIntensity,
	sunRadius,
} from "./scene";

const bodies = solarData.bodies as TSolarBody[];
const byId = new Map(bodies.map((b) => [b.id, b]));
const get = (id: string) => byId.get(id) as TSolarBody;
const planets = planetsByDistance(bodies);
const REAL = 0;
const ORIGINAL = 1;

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

describe("real end of the scale", () => {
	it("puts planets at their real distances in AU", () => {
		expect(orbitRadius(get("terre"), byId, REAL)).toBeCloseTo(1, 2);
		expect(orbitRadius(get("jupiter"), byId, REAL)).toBeCloseTo(5.2, 1);
		expect(orbitRadius(get("neptune"), byId, REAL)).toBeCloseTo(30.1, 1);
	});

	it("enlarges every body by the same factor, sun included", () => {
		for (const body of [get("terre"), get("jupiter"), get("lune")]) {
			expect(
				bodyRadius(body, REAL) / (body.equaRadius / KM_PER_AU),
			).toBeCloseTo(BODY_SCALE);
		}
		expect(sunRadius(REAL) / (696_342 / KM_PER_AU)).toBeCloseTo(BODY_SCALE);
	});

	it("orbits moons around their planet, scaled with the bodies", () => {
		const moon = get("lune");
		expect(orbitRadius(moon, byId, REAL)).toBeCloseTo(
			(moon.semimajorAxis / KM_PER_AU) * BODY_SCALE,
		);
		const earth = bodyPosition(get("terre"), 123, byId, REAL);
		const p = bodyPosition(moon, 123, byId, REAL);
		const offset = Math.hypot(p.x - earth.x, p.y - earth.y, p.z - earth.z);
		expect(offset).toBeCloseTo(orbitRadius(moon, byId, REAL));
	});

	it("lights Earth's orbit to full brightness", () => {
		expect(sunlightIntensity(REAL)).toBeCloseTo(3, 2);
	});

	it("gives the share of sunlight reaching a distance", () => {
		const earth = orbitRadius(get("terre"), byId, REAL);
		expect(sunlightFraction(earth, REAL)).toBeCloseTo(1, 2);
		// Saturn is ~9.5 AU out: about 1/90 of Earth's sunlight.
		const saturn = orbitRadius(get("saturne"), byId, REAL);
		expect(sunlightFraction(saturn, REAL)).toBeCloseTo((earth / saturn) ** 2);
		// Never brighter than full sun, even inside Earth's orbit.
		expect(sunlightFraction(0.3, REAL)).toBe(1);
	});
});

describe("original end of the scale", () => {
	it("reproduces the p5 layout's proportions", () => {
		// The p5 version at 1400px wide: Mercury 168px, Earth 252px, Neptune 1301px.
		const r = (id: string) => orbitRadius(get(id), byId, ORIGINAL);
		expect(r("mercure") / r("neptune")).toBeCloseTo(168 / 1301, 2);
		expect(r("terre") / r("neptune")).toBeCloseTo(252 / 1301, 2);
		// The sun was 140px across a 1400px canvas.
		expect(sunRadius(ORIGINAL) / r("neptune")).toBeCloseTo(140 / 1301, 2);
	});

	it("puts Neptune in the same place at both ends", () => {
		expect(orbitRadius(get("neptune"), byId, ORIGINAL)).toBeCloseTo(
			orbitRadius(get("neptune"), byId, REAL),
		);
	});
});

describe("blending", () => {
	it("moves every orbit and size steadily between the two ends", () => {
		const steps = [0, 0.25, 0.5, 0.75, 1];
		for (const body of planets) {
			const sizes = steps.map((t) => bodyRadius(body, t));
			for (let i = 1; i < sizes.length; i++) {
				expect(sizes[i]).toBeGreaterThan(sizes[i - 1]);
			}
		}
	});

	it("keeps the sun inside Mercury's orbit and planets in order at every step", () => {
		for (let t = 0; t <= 1.0001; t += 0.05) {
			expect(sunRadius(t)).toBeLessThan(orbitRadius(planets[0], byId, t));
			const radii = planets.map((p) => orbitRadius(p, byId, t));
			for (let i = 1; i < radii.length; i++) {
				expect(radii[i]).toBeGreaterThan(radii[i - 1]);
			}
		}
	});

	it("turns a full orbit per sidereal period", () => {
		const earth = get("terre");
		expect(orbitAngle(earth, earth.sideralOrbit)).toBeCloseTo(Math.PI * 2);
		const still = bodies.find((b) => !b.sideralOrbit) as TSolarBody;
		expect(orbitAngle(still, 1000)).toBe(0);
	});
});
