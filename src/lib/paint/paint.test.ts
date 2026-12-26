import { describe, expect, it, vi } from "vitest";
import type { TPaintOp } from "#/types/paint";
import { Autosaver } from "./autosave";
import { diffOps, patchOps, withoutClearedOps } from "./document";
import { boundsOfLabels, labelRegions } from "./raster";
import { clampView, fitView, toPage, zoomView } from "./view";

/** "#" is a line, "." is bare page. */
function page(rows: string[]) {
	const width = rows[0].length;
	const cells = rows.join("");
	const lines = Uint8Array.from(cells, (c) => (c === "#" ? 1 : 0));
	return { width, height: rows.length, lines };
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

describe("diffOps", () => {
	const [a, b, c, d] = ["a", "b", "c", "d"].map(
		(color): TPaintOp => ({ type: "region", color, at: [0, 0] }),
	);

	it.each([
		["painting", [a, b], [a, b, c], 1],
		["undoing and painting on", [a, b, c], [a, d], 1],
		["flattening old steps", [a, b, c], [b, c, d], 1],
		["clearing", [a, b], [], 0],
		["undoing a clear", [], [a, b], 2],
		["nothing", [a, b], [a, b], 0],
	])("sends only what is new after %s", (_, before, after, added) => {
		const patch = diffOps(before, after);
		expect(patch.add).toHaveLength(added);
		expect(patchOps(before, patch)).toEqual(after);
	});
});

describe("Autosaver", () => {
	const setup = (save: (final: boolean) => Promise<unknown>) => {
		const statuses: string[] = [];
		let busy = false;
		const saver = new Autosaver({
			save,
			isBusy: () => busy,
			onStatus: (status) => statuses.push(status),
		});
		return {
			saver,
			statuses,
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
		await vi.advanceTimersByTimeAsync(4000);
		expect(save).not.toHaveBeenCalled();
		setBusy(false);
		await vi.advanceTimersByTimeAsync(1000);
		expect(save).toHaveBeenCalledTimes(1);
		expect(statuses.at(-1)).toBe("saved");
		vi.useRealTimers();
	});

	it("doesn't put off saving forever while changes keep coming", async () => {
		vi.useFakeTimers();
		const save = vi.fn(async () => {});
		const { saver } = setup(save);
		for (let second = 0; second < 45; second++) {
			saver.touch();
			await vi.advanceTimersByTimeAsync(1000);
		}
		expect(save).toHaveBeenCalledTimes(2);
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
		const save = vi.fn(async (_final: boolean) => {});
		const { saver } = setup(save);
		saver.touch();
		await saver.flush();
		await saver.flush(true);
		await saver.flush(true);
		expect(save.mock.calls).toEqual([[false], [true]]);
		saver.dispose();
	});

	it("reads the canvas immediately when closed with unsaved changes", () => {
		const save = vi.fn(async () => {});
		const { saver } = setup(save);
		saver.touch();
		saver.dispose();
		expect(save).toHaveBeenCalledTimes(1);
	});
});
