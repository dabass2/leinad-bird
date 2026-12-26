import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPuzzle, type TPuzzle } from "./game";
import {
	clearProgress,
	countOf,
	loadProgress,
	readProgress,
	saveProgress,
	serializePuzzle,
} from "./storage";

const IMAGE = { id: "wave", width: 1600, height: 1200 };

/** Every piece in one group, where it belongs. */
const solve = (puzzle: TPuzzle): TPuzzle => ({
	...puzzle,
	groups: [{ x: 0, y: 0, pieces: puzzle.groups.flatMap((g) => g.pieces) }],
});

beforeEach(() => {
	const values: Record<string, string> = {};
	// Like the real one, its keys can be listed with Object.keys
	const methods = {
		getItem: (key: string) => values[key] ?? null,
		setItem: (key: string, value: string) => {
			values[key] = value;
		},
		removeItem: (key: string) => {
			delete values[key];
		},
	};
	vi.stubGlobal(
		"localStorage",
		new Proxy(values, {
			get: (_, key: keyof typeof methods) => methods[key],
		}),
	);
});

describe("a save per size", () => {
	it("keeps the sizes of a picture apart, last played first", () => {
		vi.useFakeTimers({ now: 1000 });
		saveProgress(IMAGE.id, 100, createPuzzle(100, IMAGE, 1.4, 1));
		vi.setSystemTime(2000);
		saveProgress(IMAGE.id, 500, createPuzzle(500, IMAGE, 1.4, 2));
		vi.useRealTimers();
		expect(readProgress([IMAGE]).started.map(({ count }) => count)).toEqual([
			500, 100,
		]);
		clearProgress(IMAGE.id, 500);
		expect(loadProgress(IMAGE, 500)).toBeNull();
		expect(loadProgress(IMAGE, 100)?.seed).toBe(1);
	});

	it("remembers what was finished after starting over", () => {
		const puzzle = createPuzzle(100, IMAGE, 1.4, 1);
		saveProgress(IMAGE.id, 100, solve(puzzle));
		expect(readProgress([IMAGE]).started[0].isDone).toBe(true);
		clearProgress(IMAGE.id, 100);
		saveProgress(IMAGE.id, 100, puzzle);
		const { started, finished } = readProgress([IMAGE]);
		expect(started[0].isDone).toBe(false);
		expect(finished).toEqual({ wave: [100] });
	});

	it("moves a save from when there was one per picture", () => {
		const puzzle = createPuzzle(200, IMAGE, 1.4, 7);
		const count = countOf(puzzle);
		localStorage.setItem("puzzle-progress-wave", serializePuzzle(puzzle));
		expect(readProgress([IMAGE]).started).toMatchObject([
			{ count, total: puzzle.grid.cols * puzzle.grid.rows },
		]);
		expect(localStorage.getItem("puzzle-progress-wave")).toBeNull();
		expect(loadProgress(IMAGE, count)?.seed).toBe(7);
	});

	it("rebuilds a damaged or missing summary from the saves", () => {
		saveProgress(IMAGE.id, 100, createPuzzle(100, IMAGE, 1.4, 1));
		localStorage.setItem("puzzle-index", "{oops");
		expect(readProgress([IMAGE]).started).toHaveLength(1);
	});
});
