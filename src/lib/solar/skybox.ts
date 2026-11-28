import { Assets, CubeTexture, type Texture } from "pixi.js";

// The Milky Way skybox: six cube-map faces built from an equirectangular
// panorama by scripts/build-skybox.py (which also rotates it so the galaxy
// crosses the planets' orbits at its real angle). Bundled through Vite, like
// the planet textures, so they're served from /assets/ in production.
const FACE_URLS = import.meta.glob<string>("../../assets/solar/skybox/*.webp", {
	eager: true,
	query: "?url",
	import: "default",
});

const FACES = ["right", "left", "top", "bottom", "front", "back"] as const;

const faceUrl = (face: (typeof FACES)[number]) => {
	const url = FACE_URLS[`../../assets/solar/skybox/${face}.webp`];
	if (!url) throw new Error(`Missing skybox face "${face}"`);
	return url;
};

export async function loadSkybox(): Promise<CubeTexture> {
	const textures = await Promise.all(
		FACES.map((face) => Assets.load<Texture>(faceUrl(face))),
	);
	const [right, left, top, bottom, front, back] = textures;
	return CubeTexture.from({
		faces: { right, left, top, bottom, front, back },
		label: "milky-way",
	});
}
