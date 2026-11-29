import {
	Container3D,
	FlatMaterial,
	Geometry3D,
	Material3D,
	Mesh3D,
	type Pointer3DEvent,
	PointLight,
	Sphere,
	SphereGeometry,
	Vector3,
	View3D,
} from "@pixi/3d";
import { OrbitCamera } from "@pixi/3d/extras";
import { Application, extend, useTick } from "@pixi/react";
import milkyWayUrl from "#/assets/solar/milky-way.jpg?url";
import {
	TEXTURED_PLANETS,
	type TSolarBody,
	textureKey,
	texturePath,
} from "#/lib/solar/bodies";
import { bandRadii, RINGS, type TRingBand } from "#/lib/solar/rings";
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
	sunlightFraction,
	sunlightIntensity,
	sunRadius,
	type TSolarSettings,
} from "#/lib/solar/scene";
import "@pixi/react/3d";
import { Assets, Matrix, type Texture, type Ticker } from "pixi.js";
import { useEffect, useMemo, useRef, useState } from "react";

extend({ View3D, Container3D, Mesh3D, PointLight });

// The dev server only serves files under /src to requests marked as images or
// scripts, and pixi's default fetch()-in-a-worker texture loader isn't, so it
// 404s in dev. Load through an <img> there; production serves either way.
if (import.meta.env.DEV) {
	Assets.setPreferences({ preferCreateImageBitmap: false });
}

const SURFACES = ["sun", ...TEXTURED_PLANETS, "saturn-rings"] as const;
const UNMIRROR = new Matrix(-1, 0, 0, 1, 1, 0);
const ORBIT_ALPHA = 110 / 255;
const FOV = 60;
const DEG = Math.PI / 180;
const AXIS_LENGTH = 40;
const ORIGIN = { x: 0, y: 0, z: 0 };
const SUN_ID = "soleil";
/** Bodies are clickable within at least this radius on screen. */
const CLICK_RADIUS_PX = 12;
/** A press that moves further than this is an orbit drag, not a click. */
const CLICK_SLOP_PX = 6;
const SKY_TILES = 3;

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
	/** Called with the body that was clicked, or null for empty space. */
	onSelect: (body: TSolarBody | null) => void;
	/** Changing this sends the camera back to the focused body or overview. */
	viewKey: number;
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
		Promise.all([
			...SURFACES.map((name) => Assets.load<Texture>(texturePath(name))),
			Assets.load<Texture>(milkyWayUrl),
		])
			.then((loaded) => {
				if (live) {
					setTextures({
						...Object.fromEntries(SURFACES.map((n, i) => [n, loaded[i]])),
						sky: loaded[SURFACES.length],
					});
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
	onSelect,
	viewKey,
}: SolarSceneProps) {
	const viewRef = useRef<View3D>(null);
	const sunRef = useRef<Mesh3D>(null);
	const skyRef = useRef<Mesh3D>(null);
	const orbitRef = useRef<OrbitCamera | null>(null);
	const [nodes] = useState(() => new Map<string, Container3D>());
	const [spheres] = useState(() => new Map<string, Mesh3D>());
	const [orbitLines] = useState(() => new Map<string, Mesh3D>());
	/** Per body: a hit sphere, grown each frame so small bodies stay clickable. */
	const [hitSpheres] = useState(() => new Map<string, Sphere>());
	const hitSphere = (id: string) => {
		let hit = hitSpheres.get(id);
		if (!hit) {
			hit = new Sphere(new Vector3(0, 0, 0), 1);
			hitSpheres.set(id, hit);
		}
		return hit;
	};
	const [sphere] = useState(
		() =>
			new SphereGeometry({ radius: 1, widthSegments: 48, heightSegments: 24 }),
	);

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
			// Drawn on the inside of the sky sphere; unlit like the sun.
			sky: (() => {
				const source = textures.sky.source;
				source.style.addressMode = "mirror-repeat";
				source.style.mipmapFilter = "linear";
				source.style.update();
				// Repeated 3x the image is drawn slightly smaller than 1:1, so it
				// needs mipmaps or faint stars shimmer as the camera moves.
				source.autoGenerateMipmaps = true;
				source.updateMipmaps();
				return new FlatMaterial({
					baseColorTexture: textures.sky,
					uvTransform: new Matrix().scale(SKY_TILES, SKY_TILES),
					doubleSided: true,
				});
			})(),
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

	const live = useRef({ shown, settings, focus, byId, height, onSelect });
	useEffect(() => {
		live.current = { shown, settings, focus, byId, height, onSelect };
	});

	// Click a body to select it, empty space to clear. A press that moves is
	// the orbit camera's drag, so only near-stationary presses count.
	useEffect(() => {
		const view = viewRef.current;
		if (!view) return;
		let down: { x: number; y: number } | null = null;
		const onDown = (e: Pointer3DEvent) => {
			down = e.button === 0 ? { x: e.global.x, y: e.global.y } : null;
		};
		const onUp = (e: Pointer3DEvent) => {
			const start = down;
			down = null;
			if (!start || e.button !== 0) return;
			if (
				Math.hypot(e.global.x - start.x, e.global.y - start.y) > CLICK_SLOP_PX
			)
				return;
			const { byId, onSelect } = live.current;
			const id = e.target3D?.label;
			onSelect((id && byId.get(id)) || null);
		};
		view.on("pointerdown", onDown);
		view.on("pointerup", onUp);
		return () => {
			view.off("pointerdown", onDown);
			view.off("pointerup", onUp);
		};
	}, []);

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

	// Fly to the focused body (or back to the overview) when the focus changes
	// or the view is reset.
	const focusId = focus?.id ?? null;
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs only when the focus or viewKey changes; it reads the latest state from `live`.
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
	}, [focusId, viewKey]);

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
		// Hit spheres live in the body's own (scaled) space, so 1 is its surface.
		const growHitSphere = (id: string, drawn: number, at: TVec) => {
			const depth = Math.hypot(
				camera.position.x - at.x,
				camera.position.y - at.y,
				camera.position.z - at.z,
			);
			const clickRadius = (CLICK_RADIUS_PX * depth) / pxPerUnitAt1;
			hitSphere(id).radius = Math.max(1, clickRadius / drawn);
		};

		// The sky is a sphere around the camera, just inside the far plane, so it
		// sits behind everything and never shifts as the camera moves.
		const sky = skyRef.current;
		if (sky) {
			const r = camera.far * 0.9;
			sky.position.set(camera.position.x, camera.position.y, camera.position.z);
			sky.scale.set(r, r, r);
		}

		const sun = sunRef.current;
		if (sun) {
			const r = drawRadius(sunRadius(settings.scale), ORIGIN);
			sun.scale.set(r, r, r);
			sun.rotation.y = sim.current.sunSpin * DEG;
			growHitSphere(SUN_ID, r, ORIGIN);
		}

		for (const body of shown) {
			const at = bodyPosition(body, days, byId, settings.scale);
			const node = nodes.get(body.id);
			if (node) {
				const r = drawRadius(bodyRadius(body, settings.scale), at);
				node.position.set(at.x, at.y, at.z);
				// The axis keeps a fixed direction in space as the planet orbits, so
				// the rings (which share the node) open and close over the year.
				// p5's y axis pointed down, so its tilt turns the other way here.
				node.rotation.set(0, 0, -axialTilt(body));
				node.scale.set(r, r, r);
				growHitSphere(body.id, r, at);
			}
			// The original sim spun each body once per orbit, about its tilted
			// axis. The followed body holds still instead: up close, a moon
			// spinning twice a second is nauseating.
			if (body.id !== focus?.id) {
				spheres.get(body.id)?.rotation.set(0, orbitAngle(body, days), 0);
			}
			const ring = orbitLines.get(body.id);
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
		<T,>(map: Map<string, T>, id: string) =>
		(node: T | null) => {
			if (!node) return;
			map.set(id, node);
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
				ref={skyRef}
				geometry={sphere}
				material={materials.sky}
				castShadow={false}
			/>
			<pixiMesh3D
				ref={sunRef}
				label={SUN_ID}
				geometry={sphere}
				material={materials.sun}
				castShadow={false}
				eventMode="static"
				cursor="pointer"
				hitVolume={hitSphere(SUN_ID)}
			/>
			{shown.map((body) => (
				<pixiContainer3D key={body.id} ref={register(nodes, body.id)}>
					<pixiMesh3D
						ref={register(spheres, body.id)}
						label={body.id}
						geometry={sphere}
						material={planetMaterials[textureKey(body) ?? "untextured"]}
						eventMode="static"
						cursor="pointer"
						hitVolume={hitSphere(body.id)}
					/>
					{RINGS[body.id] && (
						<PlanetRings
							bands={RINGS[body.id]}
							planetRadiusKm={body.equaRadius}
							brightness={
								settings.realisticLighting
									? sunlightFraction(
											orbitRadius(body, byId, settings.scale),
											settings.scale,
										)
									: 1
							}
							textures={textures}
						/>
					)}
				</pixiContainer3D>
			))}
			{settings.showOrbits &&
				shown.map((body) => (
					<OrbitLine key={body.id} ref={register(orbitLines, body.id)} />
				))}
			{settings.showAxes && <Axes />}
		</pixiView3D>
	);
}

const RING_SEGMENTS = 256;

/** A flat annulus in the XZ plane (the planet's equator), facing +Y. */
function annulus(inner: number, outer: number) {
	const positions = new Float32Array((RING_SEGMENTS + 1) * 2 * 3);
	const normals = new Float32Array((RING_SEGMENTS + 1) * 2 * 3);
	// u runs from the inner edge (0) to the outer edge (1), so a texture
	// strip maps radially.
	const uvs = new Float32Array((RING_SEGMENTS + 1) * 2 * 2);
	const indices = new Uint32Array(RING_SEGMENTS * 6);
	for (let i = 0; i <= RING_SEGMENTS; i++) {
		const a = (i / RING_SEGMENTS) * Math.PI * 2;
		const sin = Math.sin(a);
		const cos = Math.cos(a);
		positions.set(
			[inner * sin, 0, inner * cos, outer * sin, 0, outer * cos],
			i * 6,
		);
		normals.set([0, 1, 0, 0, 1, 0], i * 6);
		uvs.set([0, 0.5, 1, 0.5], i * 4);
	}
	for (let i = 0; i < RING_SEGMENTS; i++) {
		const a = i * 2;
		// Counter-clockwise seen from +Y; the material is double-sided anyway.
		indices.set([a, a + 2, a + 1, a + 1, a + 2, a + 3], i * 6);
	}
	return new Geometry3D({ positions, normals, uvs, indices });
}

const toLinear = (c: number) =>
	c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const toSrgb = (c: number) =>
	c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;

/**
 * Scales a 0xRRGGBB colour by `k` (0..1) of light. Lighting is computed in
 * linear light, so dim in linear space too, or rings come out darker than a
 * planet getting the same sunlight.
 */
const dim = (color: number, k: number) =>
	[16, 8, 0].reduce((out, shift) => {
		const c = ((color >> shift) & 0xff) / 255;
		return out | (Math.round(toSrgb(toLinear(c) * k) * 255) << shift);
	}, 0);

/**
 * A planet's rings, in units of the planet's radius so they scale with it.
 * Each band is a translucent annulus (textured for Saturn). Rings are clouds of
 * ice and dust that scatter sunlight through to both sides, so instead of
 * surface shading (which would turn the side facing away from the sun black)
 * they're unlit and dimmed by `brightness`: the share of sunlight reaching the
 * planet with realistic lighting on, full brightness otherwise.
 */
function PlanetRings({
	bands,
	planetRadiusKm,
	brightness,
	textures,
}: {
	bands: TRingBand[];
	planetRadiusKm: number;
	brightness: number;
	textures: Record<string, Texture>;
}) {
	const [parts] = useState(() =>
		bands.map((band) => {
			const { inner, outer } = bandRadii(band, planetRadiusKm);
			return {
				band,
				geometry: annulus(inner, outer),
				material: new FlatMaterial({
					baseColor: band.color,
					baseColorTexture: band.texture ? textures[band.texture] : undefined,
					alpha: band.opacity,
					alphaMode: "blend",
					doubleSided: true,
				}),
			};
		}),
	);
	useEffect(() => {
		for (const { band, material } of parts) {
			material.baseColor = dim(band.color, brightness);
		}
	}, [parts, brightness]);
	return parts.map((part) => (
		<pixiMesh3D
			key={part.band.name}
			geometry={part.geometry}
			material={part.material}
			castShadow={false}
		/>
	));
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
