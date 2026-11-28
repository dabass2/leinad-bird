import { Application, extend, useApplication, useTick } from "@pixi/react";
import {
	Assets,
	Container,
	Graphics,
	Mesh,
	Texture,
	type Ticker,
} from "pixi.js";
import { type RefObject, useEffect, useRef, useState } from "react";
import {
	TEXTURED_PLANETS,
	type TSolarBody,
	textureKey,
	texturePath,
} from "#/lib/solar/bodies";
import {
	createProjector,
	DEFAULT_CAMERA,
	FRAME_MS,
	mul,
	ORBIT_TUBE_DIAMETER,
	orbitCamera,
	orbitRing,
	placeBody,
	projectSegment,
	SUN_SPIN_PER_FRAME,
	sunOrientation,
	sunRadius,
	type TCamera,
	type TLayer,
	type TMat3,
	type TProjector,
	type TSolarSettings,
	type TVec3,
	zoomCamera,
} from "#/lib/solar/scene";
import {
	createSphereShader,
	SPHERE_QUAD,
	type TSphereShader,
} from "#/lib/solar/sphere-shader";

extend({ Container, Graphics, Mesh });

const SURFACES = ["sun", ...TEXTURED_PLANETS] as const;
const SUN_KEY = "__sun";
const UNTEXTURED_TINT: [number, number, number] = [0.5, 0.5, 0.5];
const ORBIT_ALPHA = 110 / 255;
const AXES: [number, TVec3][] = [
	[0xff0000, [1, 0, 0]],
	[0xff0000, [-1, 0, 0]],
	[0x0000ff, [0, 1, 0]],
	[0x0000ff, [0, -1, 0]],
	[0x00ff00, [0, 0, 1]],
	[0x00ff00, [0, 0, -1]],
];
const noop = () => {};

interface SolarCanvasProps {
	planets: TSolarBody[];
	/** A single body to show instead of the whole system. */
	focus: TSolarBody | null;
	settings: TSolarSettings;
}

/** Pixi renderer for the solar system: drag to orbit, scroll or pinch to zoom. */
export function SolarCanvas(props: SolarCanvasProps) {
	const hostRef = useRef<HTMLDivElement>(null);
	const camera = useRef<TCamera>({ ...DEFAULT_CAMERA });
	const [textures, setTextures] = useState<Record<string, Texture> | null>(
		null,
	);
	// @pixi/react renders children that change while app.init() is pending
	// against the uninitialised app (so useTick never starts), so hold the
	// scene back until init finishes. Cached textures on a revisit hit this.
	const [ready, setReady] = useState(false);

	useEffect(() => {
		let live = true;
		Promise.all(SURFACES.map((name) => Assets.load<Texture>(texturePath(name))))
			.then((loaded) => {
				if (live) {
					setTextures(
						Object.fromEntries(SURFACES.map((n, i) => [n, loaded[i]])),
					);
				}
			})
			.catch((err) => console.error("Failed to load solar textures", err));
		return () => {
			live = false;
		};
	}, []);

	useOrbitControls(hostRef, camera);

	return (
		<div
			ref={hostRef}
			className="absolute inset-0 cursor-grab touch-none active:cursor-grabbing [&_canvas]:block"
		>
			<Application
				resizeTo={hostRef}
				background="#000000"
				antialias
				autoDensity
				resolution={window.devicePixelRatio || 1}
				preference="webgl"
				onInit={() => setReady(true)}
			>
				{ready && textures && (
					<SolarScene {...props} textures={textures} camera={camera} />
				)}
			</Application>
		</div>
	);
}

/** Pointer drag orbits the camera; wheel and two-finger pinch zoom it. */
function useOrbitControls(
	hostRef: RefObject<HTMLDivElement | null>,
	camera: RefObject<TCamera>,
) {
	useEffect(() => {
		const el = hostRef.current;
		if (!el) return;
		const pointers = new Map<number, { x: number; y: number }>();
		let pinch = 0;
		const spread = () => {
			const [a, b] = [...pointers.values()];
			return Math.hypot(a.x - b.x, a.y - b.y);
		};

		const down = (e: PointerEvent) => {
			el.setPointerCapture(e.pointerId);
			pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
			if (pointers.size === 2) pinch = spread();
		};
		const move = (e: PointerEvent) => {
			const prev = pointers.get(e.pointerId);
			if (!prev) return;
			const next = { x: e.clientX, y: e.clientY };
			pointers.set(e.pointerId, next);
			if (pointers.size === 1) {
				orbitCamera(
					camera.current,
					next.x - prev.x,
					next.y - prev.y,
					Math.min(el.clientWidth, el.clientHeight),
				);
			} else if (pointers.size === 2) {
				const d = spread();
				if (pinch > 0 && d > 0) zoomCamera(camera.current, pinch / d);
				pinch = d;
			}
		};
		const up = (e: PointerEvent) => {
			pointers.delete(e.pointerId);
			pinch = pointers.size === 2 ? spread() : 0;
		};
		const wheel = (e: WheelEvent) => {
			e.preventDefault();
			zoomCamera(camera.current, Math.exp(e.deltaY * 0.0005));
		};

		el.addEventListener("pointerdown", down);
		el.addEventListener("pointermove", move);
		el.addEventListener("pointerup", up);
		el.addEventListener("pointercancel", up);
		el.addEventListener("wheel", wheel, { passive: false });
		return () => {
			el.removeEventListener("pointerdown", down);
			el.removeEventListener("pointermove", move);
			el.removeEventListener("pointerup", up);
			el.removeEventListener("pointercancel", up);
			el.removeEventListener("wheel", wheel);
		};
	}, [hostRef, camera]);
}

interface TSphereEntry {
	mesh: Mesh;
	sphere: TSphereShader;
}

interface SolarSceneProps extends SolarCanvasProps {
	textures: Record<string, Texture>;
	camera: RefObject<TCamera>;
}

function SolarScene({
	planets,
	focus,
	settings,
	textures,
	camera,
}: SolarSceneProps) {
	const { app } = useApplication();
	const [spheres] = useState(() => new Map<string, TSphereEntry>());
	const backRef = useRef<Graphics>(null);
	const frontRef = useRef<Graphics>(null);
	const sim = useRef({ days: 0, sunSpin: 0 });

	const bodies = !focus ? planets : focus.bodyType === "Star" ? [] : [focus];

	const live = useRef({ bodies, settings });
	useEffect(() => {
		live.current = { bodies, settings };
	});

	useTick((ticker: Ticker) => {
		const back = backRef.current;
		const front = frontRef.current;
		if (!back || !front) return;
		const { bodies, settings } = live.current;
		const { width, height } = app.screen;

		// Advance by real elapsed time so speed doesn't depend on refresh rate
		// and changing the slider doesn't make planets jump.
		const frames = Math.min(ticker.deltaMS, 100) / FRAME_MS;
		sim.current.days += settings.orbitSpeed * frames;
		sim.current.sunSpin += SUN_SPIN_PER_FRAME * frames;

		const proj = createProjector(camera.current, width, height);
		const layers: Record<TLayer, Graphics> = { back, front };
		// Lines sit just behind or just in front of the sun.
		back.zIndex = -proj.eyeDistance - 0.01;
		front.zIndex = -proj.eyeDistance + 0.01;
		back.clear();
		front.clear();

		if (settings.showAxes) {
			const extent: TVec3 = [width, height, width];
			for (const [color, dir] of AXES) {
				const end: TVec3 = [
					dir[0] * extent[0],
					dir[1] * extent[1],
					dir[2] * extent[2],
				];
				const seg = projectSegment(proj, [0, 0, 0], end);
				if (!seg) continue;
				layers[seg.layer]
					.moveTo(...seg.from)
					.lineTo(...seg.to)
					.stroke({ width: 1, color });
			}
		}

		placeSphere(
			proj,
			spheres.get(SUN_KEY),
			[0, 0, 0],
			sunRadius(width),
			sunOrientation(sim.current.sunSpin),
		);

		for (const body of bodies) {
			const place = placeBody(body, sim.current.days, settings, width);
			placeSphere(
				proj,
				spheres.get(body.id),
				place.position,
				place.size,
				place.orientation,
			);
			if (settings.showOrbits) traceOrbit(proj, layers, place.orbitRadius);
		}

		if (settings.showOrbits) {
			const orbitWidth = Math.min(
				3,
				Math.max(0.75, ORBIT_TUBE_DIAMETER * proj.scaleAt(proj.eyeDistance)),
			);
			for (const g of [back, front]) {
				g.stroke({ width: orbitWidth, color: 0xffffff, alpha: ORBIT_ALPHA });
			}
		}
	});

	return (
		<pixiContainer sortableChildren>
			<pixiGraphics ref={backRef} draw={noop} />
			<Sphere id={SUN_KEY} texture={textures.sun} spheres={spheres} />
			{bodies.map((body) => {
				const key = textureKey(body);
				return (
					<Sphere
						key={body.id}
						id={body.id}
						texture={key ? textures[key] : Texture.WHITE}
						tint={key ? undefined : UNTEXTURED_TINT}
						spheres={spheres}
					/>
				);
			})}
			<pixiGraphics ref={frontRef} draw={noop} />
		</pixiContainer>
	);
}

/** Adds an orbit ring's segments to the back/front paths (stroked by the caller). */
function traceOrbit(
	proj: TProjector,
	layers: Record<TLayer, Graphics>,
	radius: number,
) {
	const ends: Record<TLayer, [number, number] | null> = {
		back: null,
		front: null,
	};
	const ring = orbitRing(radius);
	for (let i = 0; i < ring.length - 1; i++) {
		const seg = projectSegment(proj, ring[i], ring[i + 1]);
		if (!seg) {
			ends.back = ends.front = null;
			continue;
		}
		const g = layers[seg.layer];
		const end = ends[seg.layer];
		if (!end || end[0] !== seg.from[0] || end[1] !== seg.from[1]) {
			g.moveTo(...seg.from);
		}
		g.lineTo(...seg.to);
		ends[seg.layer] = seg.to;
	}
}

function placeSphere(
	proj: TProjector,
	entry: TSphereEntry | undefined,
	position: TVec3,
	radius: number,
	orientation: TMat3,
) {
	if (!entry) return;
	const { mesh, sphere } = entry;
	const center = proj.project(position);
	if (!center) {
		mesh.visible = false;
		return;
	}
	const radiusPx = radius * proj.scaleAt(center.depth);
	mesh.visible = true;
	mesh.position.set(center.x, center.y);
	mesh.scale.set(radiusPx);
	mesh.zIndex = -center.depth;
	sphere.update(mul(proj.view, orientation), radiusPx);
}

interface SphereProps {
	id: string;
	texture: Texture;
	tint?: [number, number, number];
	spheres: Map<string, TSphereEntry>;
}

/** A textured sphere impostor; the scene's ticker positions it every frame. */
function Sphere({ id, texture, tint, spheres }: SphereProps) {
	const [sphere] = useState(() => createSphereShader(texture, tint));
	const meshRef = useRef<Mesh>(null);

	useEffect(() => {
		const mesh = meshRef.current;
		if (!mesh) return;
		spheres.set(id, { mesh, sphere });
		return () => {
			spheres.delete(id);
		};
	}, [id, sphere, spheres]);

	return (
		<pixiMesh
			ref={meshRef}
			geometry={SPHERE_QUAD}
			shader={sphere.shader}
			visible={false}
		/>
	);
}
