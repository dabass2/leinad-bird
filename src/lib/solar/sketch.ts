import type p5 from "p5";
import {
	DEFAULT_ORBIT_ZOOM,
	PLANET_ORBIT_ZOOM,
	TEXTURED_PLANETS,
	type TSolarBody,
	textureKey,
	texturePath,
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

export interface TSketchState {
	width: number;
	height: number;
	planets: TSolarBody[];
	/** A single body to show instead of the whole system. */
	focus: TSolarBody | null;
	settings: TSolarSettings;
}

// Distances are mapped linearly from Mercury's orbit out to the furthest body
// in the API (a comet) onto 30%..100% of the canvas width.
const MIN_SEMI_MAJOR_KM = 57_909_227;
const MAX_SEMI_MAJOR_KM = 151_692_240_180;
const TRUE_SCALE_FACTOR = 0.0008;
const MIN_BODY_SIZE = 1.5;
const SUN_SPIN_PER_FRAME = 0.289;
const FRAME_MS = 1000 / 60;

/**
 * p5 instance-mode sketch. `getState` is read every frame so React can change
 * settings without recreating the canvas.
 */
export function createSolarSketch(getState: () => TSketchState) {
	return (p: p5) => {
		const textures: Record<string, p5.Image> = {};
		let sunTexture: p5.Image;
		let simDays = 0;
		let sunSpin = 0;

		const scaleToCanvas = (km: number, zoom: number) => {
			const min = p.width * 0.3;
			return (
				(((p.width - min) * (km - MIN_SEMI_MAJOR_KM)) /
					(MAX_SEMI_MAJOR_KM - MIN_SEMI_MAJOR_KM) +
					min) *
				zoom
			);
		};

		const drawAxes = () => {
			p.push();
			p.strokeWeight(1);
			p.stroke(255, 0, 0);
			p.line(-p.width, 0, 0, p.width, 0, 0);
			p.stroke(0, 0, 255);
			p.line(0, -p.height, 0, 0, p.height, 0);
			p.stroke(0, 255, 0);
			p.line(0, 0, -p.width, 0, 0, p.width);
			p.pop();
		};

		const drawBody = (body: TSolarBody, settings: TSolarSettings) => {
			const key = textureKey(body);
			const zoom = key ? PLANET_ORBIT_ZOOM[key] : DEFAULT_ORBIT_ZOOM;
			const orbitRadius = scaleToCanvas(body.semimajorAxis, zoom);
			const radiusKm = body.equaRadius || body.meanRadius;
			const size = settings.toScale
				? Math.max(radiusKm * TRUE_SCALE_FACTOR, MIN_BODY_SIZE)
				: scaleToCanvas(radiusKm, 1) * 0.03;

			p.push();
			p.noStroke();
			if (key) p.texture(textures[key]);
			else p.fill(128);
			if (body.sideralOrbit) p.rotateY(simDays / body.sideralOrbit);
			p.rotateZ(body.axialTilt);
			p.translate(0, 0, orbitRadius);
			p.sphere(size, 24, 24);
			p.pop();

			if (settings.showOrbits) {
				p.push();
				p.noStroke();
				p.fill(255, 255, 255, 110);
				p.rotateX(90);
				p.torus(orbitRadius, 1, 128, 24);
				p.pop();
			}
		};

		p.preload = () => {
			sunTexture = p.loadImage(texturePath("sun"));
			for (const name of TEXTURED_PLANETS) {
				textures[name] = p.loadImage(texturePath(name));
			}
		};

		p.setup = () => {
			const { width, height } = getState();
			p.createCanvas(width, height, p.WEBGL);
			p.angleMode(p.DEGREES);
		};

		p.draw = () => {
			const { width, height, planets, focus, settings } = getState();
			if (width > 0 && (p.width !== width || p.height !== height)) {
				p.resizeCanvas(width, height);
			}

			// Advance by real elapsed time so speed doesn't depend on refresh rate
			// and changing the slider doesn't make planets jump.
			const frames = Math.min(p.deltaTime, 100) / FRAME_MS;
			simDays += settings.orbitSpeed * frames;
			sunSpin += SUN_SPIN_PER_FRAME * frames;

			p.background(0);
			p.orbitControl();
			if (settings.showAxes) drawAxes();

			p.push();
			p.noStroke();
			p.rotateY(sunSpin);
			p.texture(sunTexture);
			p.sphere(p.width * 0.1, 24, 24);
			p.pop();

			if (!focus) {
				for (const planet of planets) drawBody(planet, settings);
			} else if (focus.bodyType !== "Star") {
				drawBody(focus, settings);
			}
		};
	};
}
