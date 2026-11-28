import "@pixi/react/3d";
import {
	FlatMaterial,
	Geometry3D,
	Material3D,
	Mesh3D,
	PointLight,
	SphereGeometry,
	TorusGeometry,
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
	bodySize,
	eyeDistance,
	FRAME_MS,
	ORBIT_TUBE_RADIUS,
	orbitAngle,
	orbitPosition,
	orbitRadius,
	SUN_SPIN_PER_FRAME,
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
const DEG = Math.PI / 180;

interface SolarCanvasProps {
	width: number;
	height: number;
	planets: TSolarBody[];
	/** A single body to show instead of the whole system. */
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

function SolarScene({
	width,
	height,
	planets,
	focus,
	settings,
	textures,
}: SolarSceneProps) {
	const viewRef = useRef<View3D>(null);
	const sunRef = useRef<Mesh3D>(null);
	const orbitRef = useRef<OrbitCamera | null>(null);
	const [meshes] = useState(() => new Map<string, Mesh3D>());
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
	const eye = eyeDistance(height);
	const initialEye = useRef(eye);

	const bodies = !focus ? planets : focus.bodyType === "Star" ? [] : [focus];
	const planetMaterials = settings.realisticLighting
		? materials.lit
		: materials.flat;

	const live = useRef({ bodies, settings, width });
	useEffect(() => {
		live.current = { bodies, settings, width };
	});

	// p5's default camera: on the +z axis looking at the sun, 60° vertical FOV.
	useEffect(() => {
		const view = viewRef.current;
		if (!view) return;
		const d = initialEye.current;
		view.camera.position.set(0, 0, d);
		view.camera.lookAt({ x: 0, y: 0, z: 0 });
		const orbit = new OrbitCamera({
			view,
			autoUpdate: false,
			// Matches how far p5's orbitControl turned per pixel dragged.
			rotateSpeed: 0.5,
			minDistance: d * 0.15,
			maxDistance: d * 20,
		});
		orbitRef.current = orbit;
		return () => {
			orbit.destroy();
			orbitRef.current = null;
		};
	}, []);

	useTick((ticker: Ticker) => {
		const { bodies, settings, width } = live.current;
		// Advance by real elapsed time so speed doesn't depend on refresh rate
		// and changing the slider doesn't make planets jump.
		const frames = Math.min(ticker.deltaMS, 100) / FRAME_MS;
		sim.current.days += settings.orbitSpeed * frames;
		sim.current.sunSpin += SUN_SPIN_PER_FRAME * frames;

		const sun = sunRef.current;
		if (sun) {
			const r = sunRadius(width);
			sun.scale.set(r, r, r);
			sun.rotation.y = sim.current.sunSpin * DEG;
		}

		for (const body of bodies) {
			const mesh = meshes.get(body.id);
			if (!mesh) continue;
			const angle = orbitAngle(body, sim.current.days);
			const { x, y, z } = orbitPosition(orbitRadius(body, width), angle);
			const size = bodySize(body, settings, width);
			mesh.position.set(x, y, z);
			// p5's y axis points down, so its tilt turns the other way here.
			mesh.rotation.set(0, angle, -axialTilt(body));
			mesh.scale.set(size, size, size);
		}

		orbitRef.current?.update(ticker);
	});

	return (
		<pixiView3D
			ref={viewRef}
			autoResize
			camera={{ fov: 60, near: eye / 10, far: eye * 10 }}
		>
			{settings.realisticLighting && (
				<pixiPointLight intensity={sunlightIntensity(width)} />
			)}
			<pixiMesh3D
				ref={sunRef}
				geometry={sphere}
				material={materials.sun}
				castShadow={false}
			/>
			{bodies.map((body) => {
				const key = textureKey(body);
				return (
					<pixiMesh3D
						key={body.id}
						ref={(mesh: Mesh3D | null) => {
							if (!mesh) return;
							meshes.set(body.id, mesh);
							return () => {
								meshes.delete(body.id);
							};
						}}
						geometry={sphere}
						material={planetMaterials[key ?? "untextured"]}
					/>
				);
			})}
			{settings.showOrbits &&
				bodies.map((body) => (
					<OrbitRing key={body.id} radius={orbitRadius(body, width)} />
				))}
			{settings.showAxes && <Axes width={width} height={height} />}
		</pixiView3D>
	);
}

const ringMaterial = () =>
	new FlatMaterial({
		baseColor: 0xffffff,
		alpha: ORBIT_ALPHA,
		alphaMode: "blend",
	});

/** p5's torus(r, 1): a thin ring in the orbital (XZ) plane. */
function OrbitRing({ radius }: { radius: number }) {
	const [material] = useState(ringMaterial);
	const geometry = useMemo(
		() =>
			new TorusGeometry({
				radius,
				tube: ORBIT_TUBE_RADIUS,
				tubularSegments: 128,
				radialSegments: 24,
			}),
		[radius],
	);
	useEffect(() => () => geometry.destroy(), [geometry]);
	return (
		<pixiMesh3D geometry={geometry} material={material} castShadow={false} />
	);
}

const AXIS_COLORS = [0xff0000, 0x0000ff, 0x00ff00] as const;

/** Red x, blue y and green z lines through the sun, sized to the canvas like p5's. */
function Axes({ width, height }: { width: number; height: number }) {
	const [axisMaterials] = useState(() =>
		AXIS_COLORS.map((color) => new FlatMaterial({ baseColor: color })),
	);
	const geometries = useMemo(
		() =>
			[
				[-width, 0, 0, width, 0, 0],
				[0, -height, 0, 0, height, 0],
				[0, 0, -width, 0, 0, width],
			].map(
				(line) =>
					new Geometry3D({
						positions: new Float32Array(line),
						topology: "line-list",
					}),
			),
		[width, height],
	);
	useEffect(
		() => () => {
			for (const g of geometries) g.destroy();
		},
		[geometries],
	);
	return geometries.map((geometry, i) => (
		<pixiMesh3D
			key={i}
			geometry={geometry}
			material={axisMaterials[i]}
			castShadow={false}
		/>
	));
}
