import ringData from "#/data/solar-rings.json";

export interface TRingBand {
	name: string;
	innerKm: number;
	outerKm: number;
	color: number;
	opacity: number;
	texture?: string;
}

/**
 * Narrow rings are only kilometres wide, which would be thinner than a pixel
 * at any zoom that shows the planet, so every band is drawn at least this
 * fraction of the planet's radius wide.
 */
export const MIN_BAND_WIDTH = 0.004;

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
