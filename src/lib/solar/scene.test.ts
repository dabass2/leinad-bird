import { describe, expect, it } from "vitest";
import solarData from "#/data/solar-bodies.json";
import { groupBodies, planetsByDistance, type TSolarBody } from "./bodies";
import {
	bodySize,
	DEFAULT_SOLAR_SETTINGS,
	eyeDistance,
	orbitAngle,
	orbitPosition,
	orbitRadius,
	sunlightIntensity,
	sunRadius,
} from "./scene";

const bodies = solarData.bodies as TSolarBody[];
const W = 1400;
const byId = (id: string) => bodies.find((b) => b.id === id) as TSolarBody;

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

describe("simulation rules (kept from the p5 version)", () => {
	it("uses p5's default camera distance", () => {
		expect(eyeDistance(750)).toBeCloseTo(375 / Math.tan(Math.PI / 6));
	});

	it("keeps planets outside the sun and in order", () => {
		const radii = planetsByDistance(bodies).map((b) => orbitRadius(b, W));
		expect(radii[0]).toBeGreaterThan(sunRadius(W));
		for (let i = 1; i < radii.length; i++) {
			expect(radii[i]).toBeGreaterThan(radii[i - 1]);
		}
	});

	it("turns one degree per orbital period of days, like p5", () => {
		const earth = byId("terre");
		expect(orbitAngle(earth, earth.sideralOrbit * 90)).toBeCloseTo(Math.PI / 2);
		const p = orbitPosition(100, Math.PI / 2);
		expect(p.x).toBeCloseTo(100);
		expect(p.z).toBeCloseTo(0);
	});

	it("doesn't produce NaN for bodies with no orbital period", () => {
		const still = bodies.find((b) => !b.sideralOrbit) as TSolarBody;
		expect(orbitAngle(still, 1000)).toBe(0);
	});

	it("sizes bodies to scale or not", () => {
		const earth = byId("terre");
		expect(bodySize(earth, DEFAULT_SOLAR_SETTINGS, W)).toBeCloseTo(
			earth.equaRadius * 0.0008,
		);
		const tiny = bodySize(byId("io"), DEFAULT_SOLAR_SETTINGS, W);
		expect(tiny).toBeGreaterThanOrEqual(1.5);
		const notToScale = { ...DEFAULT_SOLAR_SETTINGS, toScale: false };
		expect(bodySize(earth, notToScale, W)).toBeGreaterThan(10);
	});

	it("lights Earth's orbit to full brightness, falling off with distance", () => {
		const ps = planetsByDistance(bodies);
		const light = (b: TSolarBody) =>
			sunlightIntensity(W) / orbitRadius(b, W) ** 2;
		expect(light(byId("terre"))).toBeCloseTo(3);
		expect(light(ps[0])).toBeGreaterThan(light(ps[7]));
	});
});
