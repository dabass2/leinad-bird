import "@pixi/react/3d";
import {
	FlatMaterial,
	Geometry3D,
	Material3D,
	Mesh3D,
	PointLight,
	SphereGeometry,
	View3D,
} from "@pixi/3d";
import { OrbitCamera } from "@pixi/3d/extras";
import { Application, extend, useTick } from "@pixi/react";
import { Assets, Matrix, type Texture, type Ticker } from "pixi.js";
import { useEffect, useMemo, useRef, useState } from "react";
import {
	TEXTURED_PLANETS,
	type TSolarBody,
	textureKey,
	texturePath,
} from "#/lib/solar/bodies";
import {
	axialTilt,
	bodyPosition,
	bodyRadius,
	MIN_BODY_PX,
	OVERVIEW_CAMERA,
	orbitAngle,
	orbitRadius,
	parentOf,
	SUN_SPIN_PER_SECOND,
	sunlightIntensity,
	sunRadius,
	type TSolarSettings,
} from "#/lib/solar/scene";

extend({ View3D, Mesh3D, PointLight });

// The dev server only serves files under /src to requests marked as images or
// scripts, and pixi's default fetch()-in-a-worker texture loader isn't, so it
// 404s in dev. Load through an <img> there; production serves either way.
if (import.meta.env.DEV) {
	Assets.setPreferences({ preferCreateImageBitmap: false });
}

const SURFACES = ["sun", ...TEXTURED_PLANETS] as const;
// SphereGeometry maps images mirrored left to right; this flips them back.
const UNMIRROR = new Matrix(-1, 0, 0, 1, 1, 0);
const ORBIT_ALPHA = 110 / 255;
const FOV = 60;
const DEG = Math.PI / 180;
/** Axes reach a little past Neptune (30 AU). */
const AXIS_LENGTH = 40;
const ORIGIN = { x: 0, y: 0, z: 0 };

type TVec = { x: number; y: number; z: number };

interface SolarCanvasProps {
	height: number;
	/** The eight planets, shown in the overview. */
	planets: TSolarBody[];
	/** Every body, for looking up a moon's planet. */
	bodies: TSolarBody[];
	/** A single body to fly to and follow instead of the whole system. */
	focus: TSolarBody | null;
	settings: TSolarSettings;
}

/** @pixi/3d scene: drag to orbit, scroll or pinch to zoom, right-drag to pan. */
export function SolarCanvas(props: SolarCanvasProps) {
	const hostRef = useRef<HTMLDivElement>(null);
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

	// OrbitCamera listens for the wheel passively, so stop the page scrolling here.
	useEffect(() => {
		const el = hostRef.current;
		if (!el) return;
		const stop = (e: WheelEvent) => e.preventDefault();
		el.addEventListener("wheel", stop, { passive: false });
		return () => el.removeEventListener("wheel", stop);
	}, []);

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
				onInit={() => setReady(true)}
			>
				{ready && textures && <SolarScene {...props} textures={textures} />}
			</Application>
		</div>
	);
}

interface SolarSceneProps extends SolarCanvasProps {
	textures: Record<string, Texture>;
}

/** Which bodies to draw: the planets, or the focused body (plus its planet for a moon). */
function shownBodies(
	planets: TSolarBody[],
	focus: TSolarBody | null,
	byId: ReadonlyMap<string, TSolarBody>,
) {
	if (!focus) return planets;
	if (focus.bodyType === "Star") return [];
	const parent = parentOf(focus, byId);
	return parent ? [parent, focus] : [focus];
}

function SolarScene({
	height,
	planets,
	bodies,
	focus,
	settings,
	textures,
}: SolarSceneProps) {
	const viewRef = useRef<View3D>(null);
	const sunRef = useRef<Mesh3D>(null);
	const orbitRef = useRef<OrbitCamera | null>(null);
	const [meshes] = useState(() => new Map<string, Mesh3D>());
	const [rings] = useState(() => new Map<string, Mesh3D>());
	const [sphere] = useState(
		() =>
			new SphereGeometry({ radius: 1, widthSegments: 48, heightSegments: 24 }),
	);
	// Two sets of planet materials, swapped by the "Realistic lighting" toggle:
	// - lit: matte surfaces lit only by the point light inside the sun, so each
	//   planet has a day side and a night side;
	// - flat: unlit, the original p5 look where every body shows at full colour.
	// The sun is always unlit, so it reads as glowing either way.
	const [materials] = useState(() => {
		const sun = new FlatMaterial({
			baseColorTexture: textures.sun,
			uvTransform: UNMIRROR,
		});
		const build = (
			make: (options: {
				baseColorTexture?: Texture;
				baseColor?: number;
			}) => FlatMaterial | Material3D,
		): Record<string, FlatMaterial | Material3D> => ({
			...Object.fromEntries(
				TEXTURED_PLANETS.map((name) => [
					name,
					make({ baseColorTexture: textures[name] }),
				]),
			),
			// p5's fill(128) for bodies without a texture.
			untextured: make({ baseColor: 0x808080 }),
		});
		return {
			sun,
			lit: build(
				(o) =>
					new Material3D({
						...o,
						uvTransform: UNMIRROR,
						roughness: 1,
						metallic: 0,
					}),
			),
			flat: build((o) => new FlatMaterial({ ...o, uvTransform: UNMIRROR })),
		};
	});
	const sim = useRef({ days: 0, sunSpin: 0 });
	/** Where the followed body was last frame, to move the camera with it. */
	const followed = useRef<TVec>(ORIGIN);

	const byId = useMemo(() => new Map(bodies.map((b) => [b.id, b])), [bodies]);
	const shown = shownBodies(planets, focus, byId);
	const planetMaterials = settings.realisticLighting
		? materials.lit
		: materials.flat;

	const live = useRef({ shown, settings, focus, byId, height });
	useEffect(() => {
		live.current = { shown, settings, focus, byId, height };
	});

	useEffect(() => {
		const view = viewRef.current;
		if (!view) return;
		view.camera.position.set(
			OVERVIEW_CAMERA.x,
			OVERVIEW_CAMERA.y,
			OVERVIEW_CAMERA.z,
		);
		view.camera.lookAt(ORIGIN);
		const orbit = new OrbitCamera({
			view,
			autoUpdate: false,
			// Matches how far p5's orbitControl turned per pixel dragged.
			rotateSpeed: 0.5,
			minDistance: 1e-5,
			maxDistance: 5000,
		});
		orbitRef.current = orbit;
		return () => {
			orbit.destroy();
			orbitRef.current = null;
		};
	}, []);

	// Fly to the focused body (or back to the overview) when the focus changes.
	const focusId = focus?.id ?? null;
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs only when the focused body changes; it reads the latest state from `live`.
	useEffect(() => {
		const view = viewRef.current;
		const orbit = orbitRef.current;
		if (!view || !orbit) return;
		const { focus, byId, settings } = live.current;
		if (!focus) {
			orbit.target.set(0, 0, 0);
			view.camera.position.set(
				OVERVIEW_CAMERA.x,
				OVERVIEW_CAMERA.y,
				OVERVIEW_CAMERA.z,
			);
			followed.current = ORIGIN;
			return;
		}
		const at =
			focus.bodyType === "Star"
				? ORIGIN
				: bodyPosition(focus, sim.current.days, byId, settings.scale);
		const distance =
			focus.bodyType === "Star"
				? sunRadius(settings.scale) * 8
				: bodyRadius(focus, settings.scale) * 12;
		// Look from the sunward side, a little above and to one side, so the
		// lit face is in view.
		const sunward =
			Math.hypot(at.x, at.z) > 0 ? { x: -at.x, z: -at.z } : { x: 0, z: 1 };
		const len = Math.hypot(sunward.x, sunward.z);
		const dir = {
			x: sunward.x / len + (sunward.z / len) * 0.6,
			y: 0.35,
			z: sunward.z / len - (sunward.x / len) * 0.6,
		};
		const dirLen = Math.hypot(dir.x, dir.y, dir.z);
		orbit.target.set(at.x, at.y, at.z);
		view.camera.position.set(
			at.x + (dir.x / dirLen) * distance,
			at.y + (dir.y / dirLen) * distance,
			at.z + (dir.z / dirLen) * distance,
		);
		followed.current = at;
	}, [focusId]);

	useTick((ticker: Ticker) => {
		const view = viewRef.current;
		const orbit = orbitRef.current;
		if (!view || !orbit) return;
		const { shown, settings, focus, byId, height } = live.current;
		const camera = view.camera;

		const seconds = Math.min(ticker.deltaMS, 100) / 1000;
		sim.current.days += settings.daysPerSecond * seconds;
		sim.current.sunSpin += SUN_SPIN_PER_SECOND * seconds;
		const days = sim.current.days;

		// Follow the focused body: shift the camera and its target by however
		// far the body moved, keeping the user's angle and zoom.
		if (focus && focus.bodyType !== "Star") {
			const at = bodyPosition(focus, days, byId, settings.scale);
			const prev = followed.current;
			const d = { x: at.x - prev.x, y: at.y - prev.y, z: at.z - prev.z };
			orbit.target.set(
				orbit.target.x + d.x,
				orbit.target.y + d.y,
				orbit.target.z + d.z,
			);
			camera.position.set(
				camera.position.x + d.x,
				camera.position.y + d.y,
				camera.position.z + d.z,
			);
			followed.current = at;
		}
		orbit.update(ticker);

		// The scene spans a moon's radius to ~1,000 AU, so keep the depth range
		// relative to how far out the camera is.
		const distance = Math.hypot(
			camera.position.x - orbit.target.x,
			camera.position.y - orbit.target.y,
			camera.position.z - orbit.target.z,
		);
		camera.near = Math.max(distance * 1e-3, 1e-7);
		camera.far = distance + 3000;

		// Bodies never shrink below MIN_BODY_PX on screen.
		const pxPerUnitAt1 = height / 2 / Math.tan((FOV / 2) * DEG);
		const drawRadius = (radius: number, at: TVec) => {
			const depth = Math.hypot(
				camera.position.x - at.x,
				camera.position.y - at.y,
				camera.position.z - at.z,
			);
			return Math.max(radius, (MIN_BODY_PX * depth) / pxPerUnitAt1);
		};

		const sun = sunRef.current;
		if (sun) {
			const r = drawRadius(sunRadius(settings.scale), ORIGIN);
			sun.scale.set(r, r, r);
			sun.rotation.y = sim.current.sunSpin * DEG;
		}

		for (const body of shown) {
			const at = bodyPosition(body, days, byId, settings.scale);
			const mesh = meshes.get(body.id);
			if (mesh) {
				const r = drawRadius(bodyRadius(body, settings.scale), at);
				mesh.position.set(at.x, at.y, at.z);
				// p5's y axis points down, so its tilt turns the other way here.
				mesh.rotation.set(0, orbitAngle(body, days), -axialTilt(body));
				mesh.scale.set(r, r, r);
			}
			const ring = rings.get(body.id);
			if (ring) {
				const parent = parentOf(body, byId);
				const centre = parent
					? bodyPosition(parent, days, byId, settings.scale)
					: ORIGIN;
				const radius = orbitRadius(body, byId, settings.scale);
				ring.position.set(centre.x, centre.y, centre.z);
				ring.scale.set(radius, radius, radius);
			}
		}
	});

	const register =
		(map: Map<string, Mesh3D>, id: string) => (mesh: Mesh3D | null) => {
			if (!mesh) return;
			map.set(id, mesh);
			return () => {
				map.delete(id);
			};
		};

	return (
		<pixiView3D ref={viewRef} autoResize camera={{ fov: FOV }}>
			{settings.realisticLighting && (
				<pixiPointLight intensity={sunlightIntensity(settings.scale)} />
			)}
			<pixiMesh3D
				ref={sunRef}
				geometry={sphere}
				material={materials.sun}
				castShadow={false}
			/>
			{shown.map((body) => (
				<pixiMesh3D
					key={body.id}
					ref={register(meshes, body.id)}
					geometry={sphere}
					material={planetMaterials[textureKey(body) ?? "untextured"]}
				/>
			))}
			{settings.showOrbits &&
				shown.map((body) => (
					<OrbitLine key={body.id} ref={register(rings, body.id)} />
				))}
			{settings.showAxes && <Axes />}
		</pixiView3D>
	);
}

const ORBIT_SEGMENTS = 512;

/**
 * A 1px unit circle in the orbital (XZ) plane; the scene scales and moves it
 * to each orbit every frame, so the scale slider never rebuilds geometry.
 */
function OrbitLine({
	ref,
}: {
	ref: (mesh: Mesh3D | null) => (() => void) | undefined;
}) {
	const [material] = useState(
		() =>
			new FlatMaterial({
				baseColor: 0xffffff,
				alpha: ORBIT_ALPHA,
				alphaMode: "blend",
			}),
	);
	const [geometry] = useState(() => {
		const positions = new Float32Array(ORBIT_SEGMENTS * 6);
		for (let i = 0; i < ORBIT_SEGMENTS; i++) {
			const a = (i / ORBIT_SEGMENTS) * Math.PI * 2;
			const b = ((i + 1) / ORBIT_SEGMENTS) * Math.PI * 2;
			positions.set(
				[Math.sin(a), 0, Math.cos(a), Math.sin(b), 0, Math.cos(b)],
				i * 6,
			);
		}
		return new Geometry3D({ positions, topology: "line-list" });
	});
	return (
		<pixiMesh3D
			ref={ref}
			geometry={geometry}
			material={material}
			castShadow={false}
		/>
	);
}

const AXIS_COLORS = [0xff0000, 0x0000ff, 0x00ff00] as const;

/** Red x, blue y and green z lines through the sun. */
function Axes() {
	const [parts] = useState(() =>
		[
			[-AXIS_LENGTH, 0, 0, AXIS_LENGTH, 0, 0],
			[0, -AXIS_LENGTH, 0, 0, AXIS_LENGTH, 0],
			[0, 0, -AXIS_LENGTH, 0, 0, AXIS_LENGTH],
		].map((line, i) => ({
			geometry: new Geometry3D({
				positions: new Float32Array(line),
				topology: "line-list",
			}),
			material: new FlatMaterial({ baseColor: AXIS_COLORS[i] }),
		})),
	);
	return parts.map(({ geometry, material }, i) => (
		<pixiMesh3D
			key={i}
			geometry={geometry}
			material={material}
			castShadow={false}
		/>
	));
}
