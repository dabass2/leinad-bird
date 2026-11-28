// Simulation rules for the solar system scene: where each body sits, how big
// it is, and how fast time passes. Rendering lives in
// components/solar/SolarCanvas.tsx (@pixi/3d).
//
// Scale: one world unit is one astronomical unit, and every orbit sits at its
// real semi-major axis. Real bodies would be invisible at that scale (Earth is
// 1/23,000 of an AU across), so every body, the sun included, is enlarged by
// the same BODY_SCALE. Moons orbit their planet at their real distance times
// BODY_SCALE too, so each moon system keeps its true proportions.
import type { TSolarBody } from "./bodies";

export interface TSolarSettings {
	/** Simulated days that pass per real second. */
	daysPerSecond: number;
	showOrbits: boolean;
	showAxes: boolean;
	/** Lit only by the sun (day and night sides) vs. the original flat glow. */
	realisticLighting: boolean;
}

export const DEFAULT_SOLAR_SETTINGS: TSolarSettings = {
	// About one Earth year every six seconds, the original sim's pace.
	daysPerSecond: 60,
	// At real distances the bodies are specks from the overview; the orbits
	// are what show the layout.
	showOrbits: true,
	showAxes: false,
	realisticLighting: true,
};

export const DAYS_PER_SECOND_MAX = 300;

export const KM_PER_AU = 149_597_870.7;
/** The API's radius for the sun ("soleil"). */
export const SUN_RADIUS_KM = 696_342;
/**
 * How much every body (and every moon's distance from its planet) is enlarged.
 * 50x keeps the sun well inside Mercury's orbit (0.23 AU vs 0.39 AU).
 */
export const BODY_SCALE = 50;
/** Smallest a body is drawn on screen, so distant planets stay findable. */
export const MIN_BODY_PX = 3;
export const SUN_SPIN_PER_SECOND = 0.289 * 60;

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

export const kmToAu = (km: number) => km / KM_PER_AU;

/** Drawn radius in AU (before the minimum on-screen size is applied). */
export function bodyRadius(body: TSolarBody) {
	const km =
		body.bodyType === "Star"
			? SUN_RADIUS_KM
			: body.equaRadius || body.meanRadius;
	return kmToAu(km || 1) * BODY_SCALE;
}

export const sunRadius = () => kmToAu(SUN_RADIUS_KM) * BODY_SCALE;

/** The planet a moon orbits, if it's in the data. */
export const parentOf = (
	body: TSolarBody,
	byId: ReadonlyMap<string, TSolarBody>,
) => (body.aroundPlanet ? byId.get(body.aroundPlanet.planet) : undefined);

/**
 * Orbit radius in AU around whatever the body orbits: the sun for planets and
 * small bodies, its planet (scaled by BODY_SCALE) for moons.
 */
export function orbitRadius(
	body: TSolarBody,
	byId: ReadonlyMap<string, TSolarBody>,
) {
	const au = kmToAu(body.semimajorAxis);
	return parentOf(body, byId) ? au * BODY_SCALE : au;
}

/** Angle around the orbit after `days`: one full turn per sidereal period. */
export const orbitAngle = (body: TSolarBody, days: number) =>
	body.sideralOrbit ? (days / body.sideralOrbit) * TAU : 0;

/** Position on a circular orbit in the XZ plane, relative to its centre. */
export const orbitPosition = (radius: number, angle: number) => ({
	x: radius * Math.sin(angle),
	y: 0,
	z: radius * Math.cos(angle),
});

/** World position after `days`, including the parent's position for moons. */
export function bodyPosition(
	body: TSolarBody,
	days: number,
	byId: ReadonlyMap<string, TSolarBody>,
): { x: number; y: number; z: number } {
	const local = orbitPosition(orbitRadius(body, byId), orbitAngle(body, days));
	const parent = parentOf(body, byId);
	if (!parent) return local;
	const p = bodyPosition(parent, days, byId);
	return { x: p.x + local.x, y: p.y + local.y, z: p.z + local.z };
}

export const axialTilt = (body: TSolarBody) => body.axialTilt * DEG;

// @pixi/3d divides direct light by π, so ~3 lights a surface to its full colour.
const FULL_LIGHT = 3;

/**
 * Strength of the sun's point light. Light falls off with the square of the
 * distance; this puts Earth (1 AU) at full brightness, so Jupiter gets ~4% and
 * Neptune ~0.1%, as in reality.
 */
export const SUNLIGHT_INTENSITY = FULL_LIGHT;

/** Overview camera: above the ecliptic, far enough out to frame Neptune. */
export const OVERVIEW_CAMERA = { x: 0, y: 22, z: 52 } as const;
