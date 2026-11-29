// Simulation rules for the solar system scene: where each body sits, how big
// it is, and how fast time passes. Rendering lives in
// components/solar/SolarCanvas.tsx (@pixi/3d).
//
// One world unit is one astronomical unit. The "scale" setting (0..1) blends
// between two layouts:
//
// - 0, real: every orbit at its real semi-major axis, and every body (the sun
//   included) enlarged by the same BODY_SCALE so it's visible at all. Moons
//   orbit their planet at their real distance times BODY_SCALE, so each moon
//   system keeps its true proportions.
// - 1, original: the layout of the old p5 version, which squeezed orbits onto
//   30%..100% of the screen width with a hand-tuned multiplier per planet and
//   drew bodies far larger. It's rebuilt at a fixed reference width and
//   converted to AU so Neptune's orbit lands in the same place as the real one,
//   which keeps the overview camera working across the whole range.
//
// Orbit distances blend linearly; sizes blend geometrically, since they differ
// by ~50x between the ends and a linear blend would jump to the big end almost
// immediately. Moons always orbit their planet (the original put them around
// the sun), at their real distance scaled with their planet's size.
import type { TSolarBody } from "./bodies";

export interface TSolarSettings {
	/** Simulated days that pass per real second. */
	daysPerSecond: number;
	/** 0 = real distances and sizes, 1 = the original sim's layout. */
	scale: number;
	showOrbits: boolean;
	showAxes: boolean;
	/** Lit only by the sun (day and night sides) vs. the original flat glow. */
	realisticLighting: boolean;
}

export const DEFAULT_SOLAR_SETTINGS: TSolarSettings = {
	// About one Earth year every six seconds, the original sim's pace.
	daysPerSecond: 60,
	scale: 0.5,
	// Near the real end the bodies are specks from the overview; the orbits
	// are what show the layout.
	showOrbits: true,
	showAxes: false,
	realisticLighting: true,
};

export const DAYS_PER_SECOND_MAX = 300;

export const KM_PER_AU = 149_597_870.7;
/** The API's radius for the sun ("soleil"). */
export const SUN_RADIUS_KM = 696_342;
const EARTH_SEMI_MAJOR_KM = 149_598_023;
const NEPTUNE_SEMI_MAJOR_KM = 4_498_396_441;
/**
 * At the real end, how much every body (and every moon's distance from its
 * planet) is enlarged. 50x keeps the sun well inside Mercury's orbit
 * (0.23 AU vs 0.39 AU).
 */
export const BODY_SCALE = 50;
/** Smallest a body is drawn on screen, so distant planets stay findable. */
export const MIN_BODY_PX = 3;
export const SUN_SPIN_PER_SECOND = 0.289 * 60;

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

export const kmToAu = (km: number) => km / KM_PER_AU;

// --- The original p5 layout (scale = 1) -------------------------------------

/** Canvas width the original layout is evaluated at. */
const LEGACY_WIDTH = 1400;
const LEGACY_MIN_SEMI_MAJOR_KM = 57_909_227;
const LEGACY_MAX_SEMI_MAJOR_KM = 151_692_240_180;
const LEGACY_SIZE_PER_KM = 0.0008;
const LEGACY_MIN_SIZE = 1.5;
const LEGACY_ORBIT_ZOOM: Record<string, number> = {
	mercure: 0.4,
	venus: 0.5,
	terre: 0.6,
	mars: 0.7,
	jupiter: 1.1,
	saturne: 1.6,
	uranus: 2.2,
	neptune: 2.9,
};
const LEGACY_DEFAULT_ORBIT_ZOOM = 3;

/** The p5 version's distance mapping, in its pixels. */
function legacyScaleToCanvas(km: number, zoom: number) {
	const min = LEGACY_WIDTH * 0.3;
	return (
		(((LEGACY_WIDTH - min) * (km - LEGACY_MIN_SEMI_MAJOR_KM)) /
			(LEGACY_MAX_SEMI_MAJOR_KM - LEGACY_MIN_SEMI_MAJOR_KM) +
			min) *
		zoom
	);
}

/** AU per original-layout pixel: puts Neptune's orbit where the real one is. */
const LEGACY_AU =
	kmToAu(NEPTUNE_SEMI_MAJOR_KM) /
	legacyScaleToCanvas(NEPTUNE_SEMI_MAJOR_KM, LEGACY_ORBIT_ZOOM.neptune);

const legacyOrbitRadius = (body: TSolarBody) =>
	legacyScaleToCanvas(
		body.semimajorAxis,
		LEGACY_ORBIT_ZOOM[body.id] ?? LEGACY_DEFAULT_ORBIT_ZOOM,
	) * LEGACY_AU;

const legacyBodyRadius = (km: number) =>
	Math.max(km * LEGACY_SIZE_PER_KM, LEGACY_MIN_SIZE) * LEGACY_AU;

const legacySunRadius = LEGACY_WIDTH * 0.1 * LEGACY_AU;

// --- Blending ----------------------------------------------------------------

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Geometric blend: even steps in ratio rather than in absolute size. */
const blendSize = (a: number, b: number, t: number) => a * (b / a) ** t;

const radiusKm = (body: TSolarBody) =>
	(body.bodyType === "Star"
		? SUN_RADIUS_KM
		: body.equaRadius || body.meanRadius) || 1;

/** Drawn radius in AU (before the minimum on-screen size is applied). */
export function bodyRadius(body: TSolarBody, scale: number) {
	if (body.bodyType === "Star") return sunRadius(scale);
	const km = radiusKm(body);
	return blendSize(kmToAu(km) * BODY_SCALE, legacyBodyRadius(km), scale);
}

export const sunRadius = (scale: number) =>
	blendSize(kmToAu(SUN_RADIUS_KM) * BODY_SCALE, legacySunRadius, scale);

/** The planet a moon orbits, if it's in the data. */
export const parentOf = (
	body: TSolarBody,
	byId: ReadonlyMap<string, TSolarBody>,
) => (body.aroundPlanet ? byId.get(body.aroundPlanet.planet) : undefined);

/**
 * Orbit radius in AU around whatever the body orbits: the sun for planets and
 * small bodies, its planet for moons.
 */
export function orbitRadius(
	body: TSolarBody,
	byId: ReadonlyMap<string, TSolarBody>,
	scale: number,
) {
	const parent = parentOf(body, byId);
	if (parent) {
		// Grow the moon's orbit with its planet so the system keeps its shape.
		const growth = bodyRadius(parent, scale) / bodyRadius(parent, 0);
		return kmToAu(body.semimajorAxis) * BODY_SCALE * growth;
	}
	return lerp(kmToAu(body.semimajorAxis), legacyOrbitRadius(body), scale);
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
	scale: number,
): { x: number; y: number; z: number } {
	const local = orbitPosition(
		orbitRadius(body, byId, scale),
		orbitAngle(body, days),
	);
	const parent = parentOf(body, byId);
	if (!parent) return local;
	const p = bodyPosition(parent, days, byId, scale);
	return { x: p.x + local.x, y: p.y + local.y, z: p.z + local.z };
}

export const axialTilt = (body: TSolarBody) => body.axialTilt * DEG;

// @pixi/3d divides direct light by π, so ~3 lights a surface to its full colour.
const FULL_LIGHT = 3;

/**
 * Strength of the sun's point light. Light falls off with the square of the
 * distance; this puts Earth's orbit at full brightness at any scale, so at the
 * real end Jupiter gets ~4% and Neptune ~0.1%, as in reality.
 */
export function sunlightIntensity(scale: number) {
	const earthOrbit = lerp(
		kmToAu(EARTH_SEMI_MAJOR_KM),
		legacyScaleToCanvas(EARTH_SEMI_MAJOR_KM, LEGACY_ORBIT_ZOOM.terre) *
			LEGACY_AU,
		scale,
	);
	return FULL_LIGHT * earthOrbit * earthOrbit;
}

/**
 * Share of full sunlight (0..1) reaching `distance` AU from the sun, with the
 * same falloff as the point light: 1 at Earth's orbit, less farther out.
 */
export const sunlightFraction = (distance: number, scale: number) =>
	Math.min(1, sunlightIntensity(scale) / (FULL_LIGHT * distance * distance));

/** Overview camera: above the ecliptic, far enough out to frame Neptune. */
export const OVERVIEW_CAMERA = { x: 0, y: 22, z: 52 } as const;
