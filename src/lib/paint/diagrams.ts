import { Delaunay } from "d3-delaunay";
import type { TRegion } from "#/types/paint";

/** Generated line art, different every time for the random ones. */
export type TPattern = {
	id: string;
	name: string;
	generate: (width: number, height: number) => TRegion[];
};

const MARGIN = 0.03;

const voronoi: TPattern = {
	id: "voronoi",
	name: "Mosaic",
	generate: (width, height) => {
		const count = 50;
		const margin = Math.min(width, height) * MARGIN;
		const seeds = Array.from(
			{ length: count },
			() =>
				[
					margin + Math.random() * (width - margin * 2),
					margin + Math.random() * (height - margin * 2),
				] as [number, number],
		);
		const cells = Delaunay.from(seeds).voronoi([
			margin,
			margin,
			width - margin,
			height - margin,
		]);
		return seeds.flatMap(([x, y], i) => {
			const polygon = cells.cellPolygon(i);
			if (!polygon) return [];
			return {
				id: `voronoi-${i}`,
				number: 0,
				labelPosition: { x, y },
				// cellPolygon repeats the first point at the end; drop it
				points: polygon.slice(0, -1).flat().map(Math.round),
			};
		});
	},
};

const grid: TPattern = {
	id: "grid",
	name: "Grid",
	generate: (width, height) => {
		const margin = Math.min(width, height) * MARGIN;
		const cols = width > height ? 8 : 6;
		const rows = width > height ? 6 : 8;
		const cellWidth = (width - margin * 2) / cols;
		const cellHeight = (height - margin * 2) / rows;
		return Array.from({ length: rows * cols }, (_, i) => {
			const left = margin + (i % cols) * cellWidth;
			const top = margin + Math.floor(i / cols) * cellHeight;
			const right = left + cellWidth;
			const bottom = top + cellHeight;
			return {
				id: `grid-${i}`,
				number: 0,
				labelPosition: { x: left + cellWidth / 2, y: top + cellHeight / 2 },
				points: [left, top, right, top, right, bottom, left, bottom].map(
					Math.round,
				),
			};
		});
	},
};

export const PATTERNS: TPattern[] = [voronoi, grid];

export const generatePattern = (
	id: string | undefined,
	width: number,
	height: number,
) => PATTERNS.find((pattern) => pattern.id === id)?.generate(width, height);

export const PAINT_OUTLINE_COLOR = "#404945";

/** The regions' outlines as SVG path data. */
export const regionsToPath = (regions: TRegion[]) =>
	regions
		.map(({ points }) => {
			let d = "";
			for (let i = 0; i + 1 < points.length; i += 2) {
				d += `${i === 0 ? "M" : "L"}${points[i]} ${points[i + 1]}`;
			}
			return `${d}Z`;
		})
		.join("");
