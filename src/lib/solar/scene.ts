// Simulation rules for the solar system scene, kept from the original p5
// version: where each body sits, how big it is, and how fast time passes.
// Rendering lives in components/solar/SolarCanvas.tsx (@pixi/3d).
import {
	DEFAULT_ORBIT_ZOOM,
	PLANET_ORBIT_ZOOM,
	type TSolarBody,
	textureKey,
} from "./bodies";

export interface TSolarSettings {
	/** Simulated days per frame (at 60fps). */
	orbitSpeed: number;
	toScale: boolean;
	showOrbits: boolean;
	showAxes: boolean;
	/** Lit only by the sun (day and night sides) vs. the original flat glow. */
	realisticLighting: boolean;
}

export const DEFAULT_SOLAR_SETTINGS: TSolarSettings = {
	orbitSpeed: 365,
	toScale: true,
	showOrbits: false,
	showAxes: false,
	realisticLighting: true,
};

export const ORBIT_SPEED_MAX = 1825;

// Distances are mapped linearly from Mercury's orbit out to the furthest body
// in the API (a comet) onto 30%..100% of the canvas width. World units are
// pixels at the sun's distance from the camera, as in p5.
const MIN_SEMI_MAJOR_KM = 57_909_227;
const MAX_SEMI_MAJOR_KM = 151_692_240_180;
const TRUE_SCALE_FACTOR = 0.0008;
const MIN_BODY_SIZE = 1.5;
export const SUN_SPIN_PER_FRAME = 0.289;
export const FRAME_MS = 1000 / 60;
/** Orbit rings are drawn as a torus with this tube radius. */
export const ORBIT_TUBE_RADIUS = 1;

const DEG = Math.PI / 180;

/** p5's default camera distance: the sun's plane shows one unit per pixel. */
export const eyeDistance = (height: number) =>
	height / 2 / Math.tan(Math.PI / 6);

export const sunRadius = (width: number) => width * 0.1;

export function scaleToCanvas(km: number, zoom: number, width: number) {
	const min = width * 0.3;
	return (
		(((width - min) * (km - MIN_SEMI_MAJOR_KM)) /
			(MAX_SEMI_MAJOR_KM - MIN_SEMI_MAJOR_KM) +
			min) *
		zoom
	);
}

export const orbitRadius = (body: TSolarBody, width: number) => {
	const key = textureKey(body);
	return scaleToCanvas(
		body.semimajorAxis,
		key ? PLANET_ORBIT_ZOOM[key] : DEFAULT_ORBIT_ZOOM,
		width,
	);
};

export function bodySize(
	body: TSolarBody,
	settings: TSolarSettings,
	width: number,
) {
	const radiusKm = body.equaRadius || body.meanRadius;
	return settings.toScale
		? Math.max(radiusKm * TRUE_SCALE_FACTOR, MIN_BODY_SIZE)
		: scaleToCanvas(radiusKm, 1, width) * 0.03;
}

/** Orbit angle in radians after `simDays`; p5 turned sideralOrbit days into 1°. */
export const orbitAngle = (body: TSolarBody, simDays: number) =>
	body.sideralOrbit ? (simDays / body.sideralOrbit) * DEG : 0;

/** Position on the orbit: the p5 rotateY(angle) * translate(0, 0, r). */
export const orbitPosition = (radius: number, angle: number) => ({
	x: radius * Math.sin(angle),
	y: 0,
	z: radius * Math.cos(angle),
});

export const axialTilt = (body: TSolarBody) => body.axialTilt * DEG;

const EARTH_SEMI_MAJOR_KM = 149_598_023;
// @pixi/3d divides direct light by π, so ~3 lights a surface to its full colour.
const FULL_LIGHT = 3;

/**
 * Strength of the sun's point light. Light falls off with the square of the
 * distance, so this sets surfaces at Earth's orbit to full brightness; closer
 * planets come out brighter and farther ones dimmer.
 */
export function sunlightIntensity(width: number) {
	const earthOrbit = scaleToCanvas(
		EARTH_SEMI_MAJOR_KM,
		PLANET_ORBIT_ZOOM.earth,
		width,
	);
	return FULL_LIGHT * earthOrbit * earthOrbit;
}
