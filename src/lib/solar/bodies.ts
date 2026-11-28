/** One body from the Solar System OpenData API (`GET /rest/bodies`). */
export interface TSolarBody {
	id: string;
	name: string;
	englishName: string;
	isPlanet: boolean;
	bodyType: string;
	semimajorAxis: number;
	equaRadius: number;
	meanRadius: number;
	sideralOrbit: number;
	sideralRotation: number;
	axialTilt: number;
	gravity: number;
	density: number;
	avgTemp: number;
	discoveredBy: string;
	discoveryDate: string;
	mass: { massValue: number; massExponent: number } | null;
	aroundPlanet: { planet: string } | null;
	moons: { moon: string }[] | null;
}

/** Planet names that have a texture under public/solar/. */
export const TEXTURED_PLANETS = [
	"mercury",
	"venus",
	"earth",
	"mars",
	"jupiter",
	"saturn",
	"uranus",
	"neptune",
] as const;

// Orbits are squeezed onto the screen, so each planet gets its own multiplier
// to keep the inner ones from piling up on the sun.
export const PLANET_ORBIT_ZOOM: Record<string, number> = {
	mercury: 0.4,
	venus: 0.5,
	earth: 0.6,
	mars: 0.7,
	jupiter: 1.1,
	saturn: 1.6,
	uranus: 2.2,
	neptune: 2.9,
};
export const DEFAULT_ORBIT_ZOOM = 3;

// Bundled through Vite so they ship as hashed files under /assets/ with the
// rest of the build. Don't move them to public/solar: in production,
// /solar/* is routed to the legacy Vue app, so those URLs never reach bird.
const TEXTURE_URLS = import.meta.glob<string>("../../assets/solar/*.webp", {
	eager: true,
	query: "?url",
	import: "default",
});

export const texturePath = (name: string) => {
	const url = TEXTURE_URLS[`../../assets/solar/${name}.webp`];
	if (!url) throw new Error(`No solar texture named "${name}"`);
	return url;
};

export const bodyLabel = (body: TSolarBody) => body.englishName || body.id;

export const textureKey = (body: TSolarBody) =>
	(TEXTURED_PLANETS as readonly string[]).includes(
		body.englishName.toLowerCase(),
	)
		? body.englishName.toLowerCase()
		: null;

export interface TBodyGroup {
	title: string;
	bodies: TSolarBody[];
}

const GROUP_ORDER = [
	["Star", "Star"],
	["Planet", "Planets"],
	["Dwarf Planet", "Dwarf planets"],
	["Moon", "Moons"],
	["Asteroid", "Asteroids"],
	["Comet", "Comets"],
] as const;

/** Splits bodies into display groups; planets sort by distance, the rest by name. */
export function groupBodies(bodies: TSolarBody[]): TBodyGroup[] {
	const known = new Set<string>(GROUP_ORDER.map(([type]) => type));
	const groups: TBodyGroup[] = GROUP_ORDER.map(([type, title]) => ({
		title,
		bodies: bodies.filter((b) => b.bodyType === type),
	}));
	groups.push({
		title: "Other",
		bodies: bodies.filter((b) => !known.has(b.bodyType)),
	});
	for (const group of groups) {
		group.bodies.sort((a, b) =>
			group.title === "Planets"
				? a.semimajorAxis - b.semimajorAxis
				: bodyLabel(a).localeCompare(bodyLabel(b), undefined, {
						numeric: true,
					}),
		);
	}
	return groups.filter((g) => g.bodies.length > 0);
}

/** The eight planets, closest to the sun first. */
export const planetsByDistance = (bodies: TSolarBody[]) =>
	bodies
		.filter((b) => b.bodyType === "Planet")
		.sort((a, b) => a.semimajorAxis - b.semimajorAxis);

const num = (n: number, digits = 2) =>
	n.toLocaleString(undefined, { maximumFractionDigits: digits });

/** Human-readable facts for the details table; empty values are skipped. */
export function bodyFacts(
	body: TSolarBody,
	byId: Map<string, TSolarBody>,
): [string, string][] {
	const parentId = body.aroundPlanet?.planet;
	const parent = parentId ? byId.get(parentId) : undefined;
	const orbits = parent
		? bodyLabel(parent)
		: (parentId ?? (body.bodyType === "Star" ? null : "Sun"));

	const facts: [string, string | null][] = [
		["Type", body.bodyType],
		["Orbits", orbits],
		["Discovered by", body.discoveredBy || null],
		["Discovered", body.discoveryDate || null],
		[
			"Semi-major axis",
			body.semimajorAxis ? `${num(body.semimajorAxis, 0)} km` : null,
		],
		[
			"Equatorial radius",
			body.equaRadius ? `${num(body.equaRadius, 1)} km` : null,
		],
		["Gravity", body.gravity ? `${num(body.gravity)} m/s²` : null],
		[
			"Orbital period",
			body.sideralOrbit ? `${num(body.sideralOrbit)} days` : null,
		],
		[
			"Rotation period",
			body.sideralRotation ? `${num(body.sideralRotation)} hours` : null,
		],
		[
			"Mass",
			body.mass
				? `${num(body.mass.massValue, 3)} × 10^${body.mass.massExponent} kg`
				: null,
		],
		["Density", body.density ? `${num(body.density, 3)} g/cm³` : null],
		["Axial tilt", body.axialTilt ? `${num(body.axialTilt)}°` : null],
		["Average temp", body.avgTemp ? `${num(body.avgTemp, 0)} K` : null],
		["Moons", body.moons?.length ? String(body.moons.length) : null],
		["ID", body.id],
	];
	return facts.filter((f): f is [string, string] => f[1] !== null);
}
