// Planetary rings. The Solar System OpenData API has no ring data, so these
// are hand-entered from NASA's planetary ring fact sheets
// (nssdc.gsfc.nasa.gov/planetary/factsheet/*ringfact.html): distances are km
// from the planet's centre. Colours and opacities are approximations of how
// each system looks in spacecraft images: Saturn's bright icy rings, Uranus's
// very dark narrow rings, and the faint dusty rings of Jupiter and Neptune.

export interface TRingBand {
	name: string;
	innerKm: number;
	outerKm: number;
	color: number;
	/** 0..1; how much light the band blocks. */
	opacity: number;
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
			name: "D",
			innerKm: 66_900,
			outerKm: 74_510,
			color: 0x7d7262,
			opacity: 0.08,
		},
		{
			name: "C",
			innerKm: 74_658,
			outerKm: 92_000,
			color: 0x9a8e7b,
			opacity: 0.3,
		},
		{
			name: "B",
			innerKm: 92_000,
			outerKm: 117_580,
			color: 0xd9c9a7,
			opacity: 0.9,
		},
		{
			name: "Cassini Division",
			innerKm: 117_580,
			outerKm: 122_170,
			color: 0x6e6455,
			opacity: 0.12,
		},
		{
			name: "A",
			innerKm: 122_170,
			outerKm: 133_409,
			color: 0xc8b796,
			opacity: 0.65,
		},
		// The Encke gap (133,409-133,745 km) is left empty.
		{
			name: "A (outer)",
			innerKm: 133_745,
			outerKm: 136_775,
			color: 0xc2b190,
			opacity: 0.55,
		},
		{
			name: "F",
			innerKm: 140_130,
			outerKm: 140_230,
			color: 0xbfb197,
			opacity: 0.5,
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
