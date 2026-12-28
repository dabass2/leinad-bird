import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createPuzzle, isInHeap } from "./game";
import { SOUND_CUES, type TSoundStyle } from "./soundCues";
import { createStreak, slideLevel } from "./sounds";

describe("sound files", () => {
	it.each(
		Object.keys(SOUND_CUES) as TSoundStyle[],
	)("%s holds every sound it's meant to", (style) => {
		const file = readFileSync(`src/assets/puzzle/sounds/${style}.wav`);
		// Plain WAV header: bytes per second at 28, data size at 40
		const seconds = file.readUInt32LE(40) / file.readUInt32LE(28);
		for (const takes of Object.values(SOUND_CUES[style])) {
			expect(takes.length).toBeGreaterThan(0);
			for (const [start, length] of takes) {
				expect(start + length).toBeLessThanOrEqual(seconds);
			}
		}
	});

	it("has as many playful fits on the board as off it, for the scale", () => {
		const { join, place } = SOUND_CUES.playful;
		expect(place).toHaveLength(join.length);
	});
});

describe("createStreak", () => {
	it("climbs to the top, and starts over after a pause", () => {
		const next = createStreak(3);
		expect([0, 1000, 2000, 3000].map(next)).toEqual([0, 1, 2, 2]);
		expect(next(60_000)).toBe(0);
	});
});

describe("slideLevel", () => {
	it("is silent at rest and tops out", () => {
		expect(slideLevel(0)).toBe(0);
		expect(slideLevel(0.5)).toBeLessThan(slideLevel(1));
		expect(slideLevel(50)).toBe(1);
	});
});

describe("isInHeap", () => {
	it("tells a piece in the pile from one on its own", () => {
		const puzzle = createPuzzle(180, { width: 1600, height: 1200 }, 1.5, 5);
		const [group] = puzzle.groups;
		expect(isInHeap(puzzle, group)).toBe(true);
		// In a tray that lies over the pile
		group.tray = 1;
		expect(isInHeap(puzzle, group)).toBe(false);
		group.tray = undefined;
		group.x += 10_000;
		expect(isInHeap(puzzle, group)).toBe(false);
	});
});
