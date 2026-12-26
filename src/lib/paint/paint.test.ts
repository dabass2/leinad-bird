import { describe, expect, it, vi } from "vitest";
import type { TLegacyPaintState, TPaintDocument } from "#/types/paint";
import { Autosaver } from "./autosave";
import { hexToHsv, hsvToHex, PALETTES, parseHex } from "./color";
import {
	createDocument,
	upgradeLegacyState,
	withoutClearedOps,
} from "./document";
import { boundsOfLabels, floodFill, labelRegions } from "./raster";
import { clampView, fitView, toPage, zoomView } from "./view";

/** "#" is a line, "x" is red paint, "." is bare page. */
function page(rows: string[]) {
	const width = rows[0].length;
	const cells = rows.join("");
	const lines = Uint8Array.from(cells, (c) => (c === "#" ? 1 : 0));
	const rgba = new Uint8ClampedArray(cells.length * 4);
	[...cells].forEach((c, i) => {
		if (c === "x") rgba.set([255, 0, 0, 255], i * 4);
	});
	return { width, height: rows.length, lines, rgba };
}

function draw(spans: number[], width: number, height: number) {
	const rows = Array.from({ length: height }, () => Array(width).fill("."));
	for (let i = 0; i < spans.length; i += 3) {
		rows[spans[i]].fill("o", spans[i + 1], spans[i + 2]);
	}
	return rows.map((row) => row.join(""));
}

describe("labelRegions", () => {
	it("separates enclosed areas and shares the line between them", () => {
		const { lines, width, height } = page([
			"...###...",
			"...###...",
			"...###...",
		]);
		expect([...labelRegions(lines, width, height).slice(0, 9)]).toEqual([
			1, 1, 1, 1, 1, 2, 2, 2, 2,
		]);
	});

	it("follows an area around corners", () => {
		const { lines, width, height } = page([".#...", ".#.#.", "...#."]);
		expect(new Set(labelRegions(lines, width, height))).toEqual(new Set([1]));
	});

	it("doesn't leak through a diagonal line", () => {
		const { lines, width, height } = page(["..#", ".#.", "#.."]);
		const labels = labelRegions(lines, width, height);
		expect(labels[0]).not.toBe(labels[8]);
	});
});

describe("boundsOfLabels", () => {
	it("gives the rectangle around each label, wherever its pixels are", () => {
		const labels = Int32Array.from([1, 1, 2, 0, 1, 2]);
		expect([...boundsOfLabels(labels, 3, 2)]).toEqual([
			0, 1, 0, 1, 0, 0, 1, 1, 2, 0, 2, 1,
		]);
	});
});

describe("floodFill", () => {
	const fill = (rows: string[], x: number, y: number) => {
		const { lines, rgba, width, height } = page(rows);
		const labels = labelRegions(lines, width, height);
		const spans = floodFill({
			rgba,
			width,
			height,
			x,
			y,
			regions: { lines, labels },
		});
		return draw(spans, width, height);
	};

	it("stops at line art, tucking under half of it", () => {
		expect(fill([".....##.....", ".....##....."], 0, 0)).toEqual([
			"oooooo......",
			"oooooo......",
		]);
	});

	it("stops at paint, overlapping its edge", () => {
		expect(fill(["....xxxxxx"], 0, 0)).toEqual(["oooooo...."]);
	});

	it("recolors paint of the same color", () => {
		expect(fill(["......xxxx"], 9, 0)).toEqual(["....oooooo"]);
	});

	it("fills the nearest area when the line itself is tapped", () => {
		expect(fill([".....##....."], 5, 0)).toEqual(["oooooo......"]);
	});

	it("fills a page without line art", () => {
		const { rgba, width, height } = page(["...", "..."]);
		expect(
			floodFill({ rgba, width, height, x: 1, y: 1, regions: null }),
		).toEqual([0, 0, 3, 1, 0, 3]);
	});
});

describe("color", () => {
	it("round-trips through HSV exactly, which the picker relies on", () => {
		const colors = PALETTES.flatMap((palette) => palette.colors);
		for (let n = 0; n < 0xffffff; n += 4099) {
			colors.push(`#${n.toString(16).padStart(6, "0")}`);
		}
		for (const color of colors) expect(hsvToHex(hexToHsv(color))).toBe(color);
	});

	it("parses hex as people type it", () => {
		expect(parseHex("ABC")).toBe("#aabbcc");
		expect(parseHex(" #12Ab9f ")).toBe("#12ab9f");
		expect(parseHex("#12345")).toBeNull();
	});
});

describe("view", () => {
	const paper = { width: 1000, height: 500 };
	const screen = { width: 600, height: 400 };
	const insets = { top: 50, right: 0, bottom: 50, left: 100 };

	it("centers the page between the toolbars", () => {
		expect(fitView(paper, screen, insets)).toEqual({
			scale: 0.5,
			x: 100,
			y: 75,
		});
	});

	it("keeps the point under the fingers still while zooming", () => {
		const view = { scale: 0.5, x: 100, y: 75 };
		const anchor = { x: 320, y: 210 };
		const zoomed = zoomView(view, 3, anchor, 0.1);
		expect(zoomed.scale).toBe(1.5);
		expect(toPage(zoomed, anchor)).toEqual(toPage(view, anchor));
	});

	it("never lets the page leave the screen", () => {
		const lost = clampView({ scale: 1, x: -5000, y: 5000 }, paper, screen);
		expect(lost).toEqual({ scale: 1, x: -920, y: 320 });
	});
});

describe("documents", () => {
	const legacy: TLegacyPaintState = {
		regions: [
			{
				id: "a",
				number: 1,
				labelPosition: { x: 150, y: 100 },
				points: [50, 50, 250, 50, 250, 150, 50, 150],
			},
		],
		fills: { a: "#00ff00", gone: "#0000ff" },
		strokes: [
			{
				id: "1",
				regionId: "a",
				points: [60, 60, 70, 70],
				color: "#ff0000",
				strokeWidth: 10,
			},
			{
				id: "2",
				regionId: "a",
				points: [60, 60],
				color: "#000000",
				strokeWidth: 10,
				isEraser: true,
			},
		],
	};

	it("upgrades canvases saved by the first version", () => {
		const doc = upgradeLegacyState(legacy);
		const scale = 2048 / 224;
		expect(doc.width).toBe(2048);
		expect(doc.ops).toHaveLength(3);
		expect(doc.ops[0]).toMatchObject({ type: "region", color: "#00ff00" });
		expect(doc.ops[1]).toMatchObject({
			type: "stroke",
			size: 10 * scale,
			points: [22 * scale, 22 * scale, 0.5, 32 * scale, 32 * scale, 0.5],
		});
		expect(doc.ops[1]).not.toHaveProperty("erase");
		expect(doc.ops[2]).toMatchObject({ erase: true });
	});

	it("starts pages from pictures, patterns, and nothing", () => {
		expect(createDocument("cat", false).art).toEqual({
			kind: "picture",
			id: "cat",
		});
		expect(createDocument("grid", true)).toMatchObject({
			width: 1536,
			height: 2048,
			art: { kind: "regions" },
		});
		expect(createDocument(undefined, false).art).toEqual({ kind: "blank" });
	});

	it("drops what was painted before the last clear", () => {
		const fill = { type: "region", color: "#ffffff", at: [0, 0] } as const;
		const kept = { ...fill, color: "#000000" };
		expect(
			withoutClearedOps([
				{ ...fill, at: [0, 0] },
				{ type: "clear" },
				{ ...kept, at: [0, 0] },
			]),
		).toEqual([kept]);
	});
});

describe("Autosaver", () => {
	const setup = (save: () => Promise<unknown>) => {
		const statuses: string[] = [];
		let busy = false;
		const doc = createDocument("blank", false);
		const getDocument = vi.fn((_final: boolean): TPaintDocument => doc);
		const saver = new Autosaver({
			getDocument,
			save,
			isBusy: () => busy,
			onStatus: (status) => statuses.push(status),
		});
		return {
			saver,
			statuses,
			getDocument,
			setBusy: (value: boolean) => {
				busy = value;
			},
		};
	};

	it("saves once after a burst of changes, but not mid-stroke", async () => {
		vi.useFakeTimers();
		const save = vi.fn(async () => {});
		const { saver, statuses, setBusy } = setup(save);
		saver.touch();
		saver.touch();
		setBusy(true);
		await vi.advanceTimersByTimeAsync(3000);
		expect(save).not.toHaveBeenCalled();
		setBusy(false);
		await vi.advanceTimersByTimeAsync(1000);
		expect(save).toHaveBeenCalledTimes(1);
		expect(statuses.at(-1)).toBe("saved");
		vi.useRealTimers();
	});

	it("reports a failed save and keeps the changes for a retry", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		const save = vi.fn(async () => {});
		save.mockRejectedValueOnce(new Error("offline"));
		const { saver, statuses } = setup(save);
		saver.touch();
		expect(await saver.flush()).toBe(false);
		expect(statuses.at(-1)).toBe("error");
		expect(await saver.flush()).toBe(true);
		saver.dispose();
	});

	it("follows quick saves with a complete one when put away", async () => {
		const { saver, getDocument } = setup(async () => {});
		saver.touch();
		await saver.flush();
		await saver.flush(true);
		await saver.flush(true);
		expect(getDocument.mock.calls).toEqual([[false], [true]]);
		saver.dispose();
	});

	it("reads the canvas immediately when closed with unsaved changes", () => {
		const { saver, getDocument } = setup(async () => {});
		saver.touch();
		saver.dispose();
		expect(getDocument).toHaveBeenCalledTimes(1);
	});
});
