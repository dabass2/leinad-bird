import ringData from "#/data/solar-rings.json";

// Planetary rings. The Solar System OpenData API has no ring data, so the
// bands in src/data/solar-rings.json are hand-entered from NASA's planetary ring fact sheets
// (nssdc.gsfc.nasa.gov/planetary/factsheet/*ringfact.html): distances are km
// from the planet's centre. Saturn uses a ring texture; the others are flat
// colours approximating spacecraft images: Uranus's very dark narrow rings and
// the faint dusty rings of Jupiter and Neptune.

export interface TRingBand {
	name: string;
	innerKm: number;
	outerKm: number;
	color: number;
	/** 0..1; how much light the band blocks. */
	opacity: number;
	/**
	 * A texture under src/assets/solar/ that runs radially from innerKm (left
	 * edge) to outerKm (right edge); its alpha is the ring's opacity, and
	 * `color` and `opacity` then tint it.
	 */
	texture?: string;
}

/**
 * Narrow rings are only kilometres wide, which would be thinner than a pixel
 * at any zoom that shows the planet, so every band is drawn at least this
 * fraction of the planet's radius wide.
 */
export const MIN_BAND_WIDTH = 0.004;

/**
 * Ring bands by body id, innermost first (src/data/solar-rings.json). Saturn's
 * single textured band spans 70,460-140,572 km: fitted to the texture's C/B
 * ring edges, Cassini Division and A ring edge, each within 550 km.
 */
export const RINGS: Record<string, TRingBand[]> = Object.fromEntries(
	Object.entries(ringData).map(([id, bands]) => [
		id,
		bands.map((band) => ({
			...band,
			color: Number.parseInt(band.color.slice(1), 16),
		})),
	]),
);

/**
 * A ring's inner and outer radius as multiples of the planet's radius, so the
 * ring scales with the planet at any zoom and any position of the scale slider.
 */
export function bandRadii(band: TRingBand, planetRadiusKm: number) {
	const inner = band.innerKm / planetRadiusKm;
	const outer = Math.max(band.outerKm / planetRadiusKm, inner + MIN_BAND_WIDTH);
	return { inner, outer };
}
