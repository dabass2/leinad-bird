// Renderer-agnostic 3D math for the solar system scene. Pixi only draws 2D, so
// this reproduces the p5 WEBGL scene the page used to have: same world layout,
// same default perspective camera, and the same orbit-style controls. The
// renderer projects bodies with it and draws them as textured sphere impostors.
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
}

export const DEFAULT_SOLAR_SETTINGS: TSolarSettings = {
	orbitSpeed: 365,
	toScale: true,
	showOrbits: false,
	showAxes: false,
};

export const ORBIT_SPEED_MAX = 1825;

// Distances are mapped linearly from Mercury's orbit out to the furthest body
// in the API (a comet) onto 30%..100% of the canvas width.
const MIN_SEMI_MAJOR_KM = 57_909_227;
const MAX_SEMI_MAJOR_KM = 151_692_240_180;
const TRUE_SCALE_FACTOR = 0.0008;
const MIN_BODY_SIZE = 1.5;
export const SUN_SPIN_PER_FRAME = 0.289;
export const FRAME_MS = 1000 / 60;
/** Orbit rings are drawn as a tube this thick, in world units. */
export const ORBIT_TUBE_DIAMETER = 2;
export const ORBIT_SEGMENTS = 128;

const DEG = Math.PI / 180;

/** Row-major 3x3 matrix. */
export type TMat3 = [
	number,
	number,
	number,
	number,
	number,
	number,
	number,
	number,
	number,
];
export type TVec3 = [number, number, number];

// Rotations match p5's rotateX/Y/Z (y points down the screen).
export const rotX = (a: number): TMat3 => {
	const c = Math.cos(a);
	const s = Math.sin(a);
	return [1, 0, 0, 0, c, -s, 0, s, c];
};
export const rotY = (a: number): TMat3 => {
	const c = Math.cos(a);
	const s = Math.sin(a);
	return [c, 0, s, 0, 1, 0, -s, 0, c];
};
export const rotZ = (a: number): TMat3 => {
	const c = Math.cos(a);
	const s = Math.sin(a);
	return [c, -s, 0, s, c, 0, 0, 0, 1];
};

export function mul(a: TMat3, b: TMat3): TMat3 {
	const out = new Array(9) as TMat3;
	for (let r = 0; r < 3; r++) {
		for (let c = 0; c < 3; c++) {
			out[r * 3 + c] =
				a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
		}
	}
	return out;
}

export const apply = (m: TMat3, [x, y, z]: TVec3): TVec3 => [
	m[0] * x + m[1] * y + m[2] * z,
	m[3] * x + m[4] * y + m[5] * z,
	m[6] * x + m[7] * y + m[8] * z,
];

/** Orbit camera around the origin, like p5's orbitControl(). */
export interface TCamera {
	yaw: number;
	pitch: number;
	/** Distance from the origin, as a multiple of the default eye distance. */
	zoom: number;
}

export const DEFAULT_CAMERA: TCamera = { yaw: 0, pitch: 0, zoom: 1 };
export const ZOOM_BOUNDS = { min: 0.15, max: 20 } as const;
const MAX_PITCH = Math.PI / 2 - 0.01;

/** Drag by (dx, dy) pixels on a canvas whose shorter side is `minSide`. */
export function orbitCamera(
	cam: TCamera,
	dx: number,
	dy: number,
	minSide: number,
) {
	const radPerPx = Math.PI / Math.max(minSide, 1);
	cam.yaw += dx * radPerPx;
	cam.pitch = Math.max(
		-MAX_PITCH,
		Math.min(MAX_PITCH, cam.pitch + dy * radPerPx),
	);
}

export function zoomCamera(cam: TCamera, factor: number) {
	cam.zoom = Math.max(
		ZOOM_BOUNDS.min,
		Math.min(ZOOM_BOUNDS.max, cam.zoom * factor),
	);
}

export interface TProjector {
	/** World -> camera space rotation. */
	view: TMat3;
	/** Projects a world point; null when it's behind the near plane. */
	project: (
		p: TVec3,
	) => { x: number; y: number; depth: number; z: number } | null;
	/** Camera-space z of a world point (positive is toward the viewer). */
	cameraZ: (p: TVec3) => number;
	/** Pixels per world unit at a given depth. */
	scaleAt: (depth: number) => number;
	eyeDistance: number;
	near: number;
}

/** p5's default perspective: 60° vertical FOV, eye at (h/2)/tan(30°), near at a tenth of that. */
export function createProjector(
	cam: TCamera,
	width: number,
	height: number,
): TProjector {
	const focal = height / 2 / Math.tan(Math.PI / 6);
	const eyeDistance = focal * cam.zoom;
	const near = focal * 0.1;
	const view = mul(rotX(cam.pitch), rotY(cam.yaw));
	const scaleAt = (depth: number) => focal / depth;
	return {
		view,
		eyeDistance,
		near,
		scaleAt,
		cameraZ: (p) => apply(view, p)[2],
		project: (p) => {
			const [x, y, z] = apply(view, p);
			const depth = eyeDistance - z;
			if (depth < near) return null;
			const s = scaleAt(depth);
			return { x: width / 2 + x * s, y: height / 2 + y * s, depth, z };
		},
	};
}

export function scaleToCanvas(km: number, zoom: number, width: number) {
	const min = width * 0.3;
	return (
		(((width - min) * (km - MIN_SEMI_MAJOR_KM)) /
			(MAX_SEMI_MAJOR_KM - MIN_SEMI_MAJOR_KM) +
			min) *
		zoom
	);
}

export interface TBodyPlacement {
	/** Orbit radius in world units. */
	orbitRadius: number;
	/** Sphere radius in world units. */
	size: number;
	position: TVec3;
	/** Body -> world rotation (orbit angle then axial tilt), for texturing. */
	orientation: TMat3;
}

/** Where a body sits after `simDays`, laid out exactly like the p5 version. */
export function placeBody(
	body: TSolarBody,
	simDays: number,
	settings: TSolarSettings,
	width: number,
): TBodyPlacement {
	const key = textureKey(body);
	const zoom = key ? PLANET_ORBIT_ZOOM[key] : DEFAULT_ORBIT_ZOOM;
	const orbitRadius = scaleToCanvas(body.semimajorAxis, zoom, width);
	const radiusKm = body.equaRadius || body.meanRadius;
	const size = settings.toScale
		? Math.max(radiusKm * TRUE_SCALE_FACTOR, MIN_BODY_SIZE)
		: scaleToCanvas(radiusKm, 1, width) * 0.03;
	const angle = body.sideralOrbit ? (simDays / body.sideralOrbit) * DEG : 0;
	const orientation = mul(rotY(angle), rotZ(body.axialTilt * DEG));
	// rotateY(angle) * rotateZ(tilt) * translate(0, 0, r); the tilt doesn't move (0, 0, r).
	const position: TVec3 = [
		orbitRadius * Math.sin(angle),
		0,
		orbitRadius * Math.cos(angle),
	];
	return { orbitRadius, size, position, orientation };
}

export const sunRadius = (width: number) => width * 0.1;
export const sunOrientation = (sunSpinDeg: number) => rotY(sunSpinDeg * DEG);

export type TLayer = "back" | "front";

/**
 * Lines can't be depth-tested in 2D, so each segment goes in front of or
 * behind the sun depending on which side of it the segment's midpoint is.
 * Segments are clipped to the near plane.
 */
export function projectSegment(
	proj: TProjector,
	a: TVec3,
	b: TVec3,
): { layer: TLayer; from: [number, number]; to: [number, number] } | null {
	const za = proj.cameraZ(a);
	const zb = proj.cameraZ(b);
	const da = proj.eyeDistance - za;
	const db = proj.eyeDistance - zb;
	if (da < proj.near && db < proj.near) return null;
	let p = a;
	let q = b;
	if (da < proj.near || db < proj.near) {
		// Cut a hair past the near plane so float error can't reject the point.
		const t = (proj.near * 1.001 - da) / (db - da);
		const cut: TVec3 = [
			a[0] + (b[0] - a[0]) * t,
			a[1] + (b[1] - a[1]) * t,
			a[2] + (b[2] - a[2]) * t,
		];
		if (da < proj.near) p = cut;
		else q = cut;
	}
	const pa = proj.project(p);
	const pb = proj.project(q);
	if (!pa || !pb) return null;
	return {
		layer: za + zb >= 0 ? "front" : "back",
		from: [pa.x, pa.y],
		to: [pb.x, pb.y],
	};
}

export function orbitRing(radius: number): TVec3[] {
	const points: TVec3[] = [];
	for (let i = 0; i <= ORBIT_SEGMENTS; i++) {
		const t = (i / ORBIT_SEGMENTS) * Math.PI * 2;
		points.push([radius * Math.sin(t), 0, radius * Math.cos(t)]);
	}
	return points;
}
