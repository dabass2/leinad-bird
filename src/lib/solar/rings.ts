// Planetary rings. The Solar System OpenData API has no ring data, so these
// are hand-entered from NASA's planetary ring fact sheets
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

/** Ring bands by body id, innermost first. */
export const RINGS: Record<string, TRingBand[]> = {
	saturne: [
		{
			// The texture's span was fitted to its features (C ring inner edge,
			// B ring inner edge, Cassini Division, A ring outer edge at 74,658,
			// 92,000, 117,580 and 136,775 km): ~35 km per pixel, every feature
			// within 550 km. Its faint outer tail lands on the F ring (140,180).
			name: "Main rings",
			innerKm: 70_460,
			outerKm: 140_572,
			color: 0xffffff,
			opacity: 1,
			texture: "saturn-rings",
		},
	],
	jupiter: [
		{
			name: "Halo",
			innerKm: 92_000,
			outerKm: 122_500,
			color: 0x8a6e5a,
			opacity: 0.04,
		},
		{
			name: "Main",
			innerKm: 122_500,
			outerKm: 129_000,
			color: 0xa08470,
			opacity: 0.16,
		},
		{
			name: "Amalthea gossamer",
			innerKm: 129_000,
			outerKm: 182_000,
			color: 0x8a6e5a,
			opacity: 0.035,
		},
		{
			name: "Thebe gossamer",
			innerKm: 182_000,
			outerKm: 226_000,
			color: 0x8a6e5a,
			opacity: 0.025,
		},
	],
	uranus: [
		{
			name: "6",
			innerKm: 41_836,
			outerKm: 41_838,
			color: 0x5c5c5c,
			opacity: 0.55,
		},
		{
			name: "5",
			innerKm: 42_233,
			outerKm: 42_235,
			color: 0x5c5c5c,
			opacity: 0.55,
		},
		{
			name: "4",
			innerKm: 42_570,
			outerKm: 42_572,
			color: 0x5c5c5c,
			opacity: 0.55,
		},
		{
			name: "Alpha",
			innerKm: 44_714,
			outerKm: 44_722,
			color: 0x5e5e5e,
			opacity: 0.6,
		},
		{
			name: "Beta",
			innerKm: 45_655,
			outerKm: 45_666,
			color: 0x5e5e5e,
			opacity: 0.6,
		},
		{
			name: "Eta",
			innerKm: 47_175,
			outerKm: 47_177,
			color: 0x5c5c5c,
			opacity: 0.5,
		},
		{
			name: "Gamma",
			innerKm: 47_625,
			outerKm: 47_629,
			color: 0x5e5e5e,
			opacity: 0.6,
		},
		{
			name: "Delta",
			innerKm: 48_297,
			outerKm: 48_303,
			color: 0x5e5e5e,
			opacity: 0.6,
		},
		{
			name: "Epsilon",
			innerKm: 51_120,
			outerKm: 51_178,
			color: 0x686868,
			opacity: 0.75,
		},
		{
			name: "Nu",
			innerKm: 66_100,
			outerKm: 69_900,
			color: 0x6a5e5e,
			opacity: 0.03,
		},
		{
			name: "Mu",
			innerKm: 86_000,
			outerKm: 103_000,
			color: 0x5e6a78,
			opacity: 0.025,
		},
	],
	neptune: [
		{
			name: "Galle",
			innerKm: 40_900,
			outerKm: 42_900,
			color: 0x6d5d52,
			opacity: 0.05,
		},
		{
			name: "Le Verrier",
			innerKm: 53_143,
			outerKm: 53_257,
			color: 0x7a665a,
			opacity: 0.3,
		},
		{
			name: "Lassell",
			innerKm: 53_200,
			outerKm: 57_200,
			color: 0x6d5d52,
			opacity: 0.035,
		},
		{
			name: "Arago",
			innerKm: 57_180,
			outerKm: 57_220,
			color: 0x7a665a,
			opacity: 0.15,
		},
		{
			name: "Adams",
			innerKm: 62_915,
			outerKm: 62_950,
			color: 0x7d6556,
			opacity: 0.35,
		},
	],
};

/**
 * A ring's inner and outer radius as multiples of the planet's radius, so the
 * ring scales with the planet at any zoom and any position of the scale slider.
 */
export function bandRadii(band: TRingBand, planetRadiusKm: number) {
	const inner = band.innerKm / planetRadiusKm;
	const outer = Math.max(band.outerKm / planetRadiusKm, inner + MIN_BAND_WIDTH);
	return { inner, outer };
}
