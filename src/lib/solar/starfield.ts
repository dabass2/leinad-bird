import { CubeTexture, Texture } from "pixi.js";

const FACE_SIZE = 1024;
const STAR_COUNT = 7000;

// A few star colours by spectral class, from blue-white to orange, weighted
// toward the white and yellow-white stars that dominate the naked-eye sky.
const STAR_TINTS: [number, number, number, number][] = [
	[170, 191, 255, 0.12], // O/B blue-white
	[202, 215, 255, 0.2], // A white-blue
	[248, 247, 255, 0.3], // F white
	[255, 244, 234, 0.2], // G yellow-white
	[255, 210, 161, 0.12], // K orange
	[255, 204, 111, 0.06], // M orange-red
];

/** Small deterministic PRNG so the sky is the same on every visit. */
function mulberry32(seed: number) {
	let a = seed;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

type TFace = "right" | "left" | "top" | "bottom" | "front" | "back";

/** Which cube face a direction lands on, and where on it (0..1). */
function project(x: number, y: number, z: number) {
	const ax = Math.abs(x);
	const ay = Math.abs(y);
	const az = Math.abs(z);
	let face: TFace;
	let u: number;
	let v: number;
	let m: number;
	if (ax >= ay && ax >= az) {
		face = x > 0 ? "right" : "left";
		m = ax;
		u = x > 0 ? -z : z;
		v = -y;
	} else if (ay >= az) {
		face = y > 0 ? "top" : "bottom";
		m = ay;
		u = x;
		v = y > 0 ? z : -z;
	} else {
		face = z > 0 ? "front" : "back";
		m = az;
		u = z > 0 ? x : -x;
		v = -y;
	}
	return { face, u: (u / m + 1) / 2, v: (v / m + 1) / 2 };
}

/**
 * A skybox of stars drawn into six canvases. Stars are spread evenly over the
 * sphere (so the cube's faces and corners have the same density), with
 * brightness skewed so most are faint and a few are bright, like a real sky.
 */
export function createStarfield(): CubeTexture {
	const faces = {} as Record<TFace, CanvasRenderingContext2D>;
	const canvases = {} as Record<TFace, HTMLCanvasElement>;
	for (const face of [
		"right",
		"left",
		"top",
		"bottom",
		"front",
		"back",
	] as TFace[]) {
		const canvas = document.createElement("canvas");
		canvas.width = canvas.height = FACE_SIZE;
		const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
		ctx.fillStyle = "#000";
		ctx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);
		faces[face] = ctx;
		canvases[face] = canvas;
	}

	const random = mulberry32(20261128);
	const totalWeight = STAR_TINTS.reduce((sum, t) => sum + t[3], 0);
	for (let i = 0; i < STAR_COUNT; i++) {
		// Uniform direction on the unit sphere.
		const y = random() * 2 - 1;
		const theta = random() * Math.PI * 2;
		const r = Math.sqrt(1 - y * y);
		const { face, u, v } = project(r * Math.cos(theta), y, r * Math.sin(theta));

		// Most stars are faint; a few are bright.
		const brightness = random() ** 3;
		const radius = 0.45 + brightness * 1.1;
		const alpha = 0.25 + brightness * 0.75;

		let pick = random() * totalWeight;
		let tint = STAR_TINTS[0];
		for (const t of STAR_TINTS) {
			pick -= t[3];
			if (pick <= 0) {
				tint = t;
				break;
			}
		}

		const ctx = faces[face];
		ctx.fillStyle = `rgba(${tint[0]}, ${tint[1]}, ${tint[2]}, ${alpha})`;
		ctx.beginPath();
		ctx.arc(u * FACE_SIZE, v * FACE_SIZE, radius, 0, Math.PI * 2);
		ctx.fill();
	}

	return CubeTexture.from({
		faces: {
			right: Texture.from(canvases.right),
			left: Texture.from(canvases.left),
			top: Texture.from(canvases.top),
			bottom: Texture.from(canvases.bottom),
			front: Texture.from(canvases.front),
			back: Texture.from(canvases.back),
		},
		label: "starfield",
	});
}
