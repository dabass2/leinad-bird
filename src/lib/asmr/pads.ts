import { type Mode, makeRng, Take } from "./synth";

export type PadId =
	| "creamy"
	| "clicky"
	| "bubble"
	| "wood"
	| "glass"
	| "ice"
	| "snow"
	| "leaves"
	| "gravel"
	| "sand"
	| "slime"
	| "honey"
	| "jelly"
	| "water"
	| "mallow"
	| "soap"
	| "chalk"
	| "coins"
	| "xylophone"
	| "soda";

export type Pad = {
	id: PadId;
	label: string;
	/** Keyboard key that plays it. */
	key: string;
	/** Soft blocks squash when stepped on, hard ones sink. */
	soft?: boolean;
	/** Keeps its exact pitch, where the others drift a little on every step. */
	tuned?: boolean;
	/** The block's top, and its front, which has white text on it. */
	top: string;
	front: string;
	seconds: number;
	level?: number;
	build: (take: Take, variant: number) => void;
};

/** Takes of each sound, so that stepping on a block twice isn't a copy. */
export const VARIANTS = 5;

const scale = (modes: Mode[], by: number): Mode[] =>
	modes.map(([f, g, d]) => [f * by, g, d]);

const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880];

/** In board order: the rows of a QWERTY keyboard. */
export const PADS: Pad[] = [
	{
		id: "creamy",
		label: "Creamy keys",
		key: "1",
		top: "#f6dcc4",
		front: "#8a5a3a",
		seconds: 0.35,
		build: (t) => {
			const thock: Mode[] = [
				[210, 0.6, 0.028],
				[430, 0.65, 0.02],
				[810, 0.35, 0.012],
			];
			const by = t.between(0.92, 1.08);
			t.strike(scale(thock, by));
			t.noise({ decay: 0.008, gain: 1.2, filter: "low", freq: 1500 });
			// The key coming back up
			const up = t.between(0.085, 0.11);
			t.strike(scale(thock, by * 1.5), up, 0.3);
			t.noise({
				at: up,
				decay: 0.005,
				gain: 0.3,
				filter: "low",
				freq: 1800,
			});
		},
	},
	{
		id: "clicky",
		label: "Clicky keys",
		key: "2",
		top: "#8ec5f5",
		front: "#24598c",
		seconds: 0.3,
		level: 0.75,
		build: (t) => {
			const by = t.between(0.94, 1.06);
			const click = (at: number, gain: number) => {
				t.noise({
					at,
					decay: 0.002,
					gain,
					filter: "band",
					freq: 3800 * by,
					q: 1.4,
				});
				t.strike(
					[
						[2700 * by, 0.6, 0.006],
						[4600 * by, 0.3, 0.004],
					],
					at,
					gain,
				);
			};
			click(0, 1);
			t.strike(
				[
					[390 * by, 0.45, 0.014],
					[880 * by, 0.3, 0.009],
				],
				0.016,
			);
			click(t.between(0.085, 0.11), 0.5);
		},
	},
	{
		id: "bubble",
		label: "Bubble wrap",
		key: "3",
		soft: true,
		top: "#cfeaf0",
		front: "#2f6f80",
		seconds: 0.3,
		build: (t, variant) => {
			const pop = (at: number, gain: number) => {
				const f = t.between(750, 1100);
				t.noise({ at, decay: 0.004, gain, filter: "band", freq: 1500 });
				t.chirp({
					at,
					from: f,
					to: f * 0.35,
					glide: 0.008,
					decay: 0.014,
					gain,
				});
			};
			pop(0, 1);
			if (variant % 2) pop(t.between(0.05, 0.09), 0.6);
			t.grains({
				count: 8,
				at: 0.02,
				span: 0.15,
				freq: [2500, 5000],
				decay: [0.001, 0.003],
				gain: 0.25,
				shape: "burst",
			});
		},
	},
	{
		id: "wood",
		label: "Wood",
		key: "4",
		top: "#d9a066",
		front: "#7a4a20",
		seconds: 0.4,
		build: (t) => {
			const f = t.between(400, 480);
			t.strike([
				[f, 0.9, 0.055],
				[f * 2.57, 0.4, 0.028],
				[f * 4.2, 0.15, 0.012],
			]);
			t.noise({ decay: 0.004, gain: 0.5, filter: "low", freq: 2200 });
		},
	},
	{
		id: "glass",
		label: "Glass",
		key: "5",
		top: "#bfeee6",
		front: "#26736a",
		seconds: 1.1,
		level: 0.6,
		build: (t) => {
			const f = t.between(1500, 1850);
			t.strike([
				[f, 0.6, 0.2],
				[f * 1.004, 0.3, 0.16],
				[f * 2.32, 0.25, 0.09],
				[f * 4.25, 0.1, 0.04],
			]);
			t.noise({ decay: 0.002, gain: 0.3, filter: "band", freq: 5000 });
		},
	},
	{
		id: "ice",
		label: "Ice",
		key: "Q",
		top: "#d8f1ff",
		front: "#2d6d99",
		seconds: 0.6,
		level: 0.85,
		build: (t) => {
			let at = 0;
			for (let n = 0; n < 5; n++) {
				const gain = 1 - n * 0.16;
				t.noise({
					at,
					decay: t.between(0.002, 0.006),
					gain,
					filter: "band",
					freq: t.between(1800, 5200),
					q: 2,
				});
				at += t.between(0.012, 0.06);
			}
			// The ping that runs through a frozen lake
			t.chirp({
				from: t.between(2600, 3400),
				to: 480,
				glide: 0.018,
				decay: 0.05,
				gain: 0.35,
			});
			t.strike([[150, 0.4, 0.04]]);
		},
	},
	{
		id: "snow",
		label: "Snow",
		key: "W",
		soft: true,
		top: "#ffffff",
		front: "#5f7488",
		seconds: 0.45,
		build: (t) => {
			t.grains({
				count: 110,
				span: t.between(0.24, 0.32),
				freq: [700, 2400],
				decay: [0.003, 0.009],
				gain: 0.8,
				q: 2.2,
				shape: "swell",
			});
			t.noise({
				attack: 0.1,
				decay: 0.05,
				gain: 0.18,
				filter: "low",
				freq: 700,
			});
		},
	},
	{
		id: "leaves",
		label: "Dry leaves",
		key: "E",
		top: "#e8944a",
		front: "#8f4312",
		seconds: 0.55,
		level: 0.85,
		build: (t) => {
			t.grains({
				count: 75,
				span: t.between(0.3, 0.42),
				freq: [2000, 6500],
				decay: [0.001, 0.005],
				gain: 1,
				shape: "swell",
			});
			t.noise({
				attack: 0.09,
				decay: 0.07,
				gain: 0.06,
				filter: "high",
				freq: 3000,
			});
		},
	},
	{
		id: "gravel",
		label: "Gravel",
		key: "R",
		top: "#b6b3ad",
		front: "#5a5751",
		seconds: 0.45,
		build: (t) => {
			for (let n = 0; n < 24; n++) {
				const at = t.rng() ** 1.4 * 0.28;
				const f = t.between(900, 3400);
				const gain = 0.15 + t.rng() ** 2;
				t.strike(
					[
						[f, 0.5, 0.006],
						[f * 1.83, 0.25, 0.004],
					],
					at,
					gain,
				);
				t.noise({ at, decay: 0.005, gain, filter: "band", freq: f * 0.7 });
			}
			t.noise({ decay: 0.04, gain: 0.35, filter: "low", freq: 300 });
		},
	},
	{
		id: "sand",
		label: "Sand",
		key: "T",
		soft: true,
		top: "#f0d58c",
		front: "#80611a",
		seconds: 0.55,
		level: 0.75,
		build: (t) => {
			t.noise({
				attack: 0.07,
				decay: 0.075,
				gain: 0.35,
				filter: "band",
				freq: 3200,
				toFreq: 4800,
				q: 0.7,
			});
			t.grains({
				count: 130,
				span: 0.32,
				freq: [2800, 6500],
				decay: [0.001, 0.002],
				gain: 0.5,
				shape: "swell",
			});
		},
	},
	{
		id: "slime",
		label: "Slime",
		key: "A",
		soft: true,
		top: "#8fe05a",
		front: "#37701a",
		seconds: 0.55,
		build: (t) => {
			t.noise({
				attack: 0.03,
				decay: 0.07,
				gain: 0.9,
				filter: "band",
				freq: 350,
				toFreq: 1300,
				q: 4,
			});
			for (let n = 0; n < 14; n++) {
				const f = t.between(240, 850);
				t.chirp({
					at: t.between(0, 0.3),
					from: f,
					to: f * t.between(1.4, 2.1),
					glide: 0.03,
					decay: t.between(0.008, 0.024),
					gain: t.between(0.1, 0.5),
				});
			}
		},
	},
	{
		id: "honey",
		label: "Honey",
		key: "S",
		soft: true,
		top: "#ffbe2e",
		front: "#8a5200",
		seconds: 0.8,
		build: (t) => {
			t.noise({
				attack: 0.09,
				decay: 0.12,
				gain: 0.6,
				filter: "low",
				freq: 260,
				toFreq: 650,
				q: 2.5,
			});
			for (let n = 0; n < 9; n++) {
				const f = t.between(150, 380);
				t.chirp({
					at: t.between(0.02, 0.45),
					from: f,
					to: f * 1.7,
					glide: 0.05,
					decay: t.between(0.018, 0.04),
					gain: t.between(0.15, 0.5),
				});
			}
			// Sticky strands letting go
			t.grains({
				count: 22,
				at: 0.22,
				span: 0.28,
				freq: [900, 2200],
				decay: [0.001, 0.004],
				gain: 0.6,
				q: 3,
				shape: "swell",
			});
		},
	},
	{
		id: "jelly",
		label: "Jelly",
		key: "D",
		soft: true,
		top: "#ff8fb8",
		front: "#a32a5c",
		seconds: 0.7,
		build: (t) => {
			const f = t.between(150, 190);
			const { samples, sampleRate } = t;
			let phase = 0;
			for (let i = 0; i < samples.length; i++) {
				const s = i / sampleRate;
				const wobble = Math.sin(2 * Math.PI * 13 * s) * Math.exp(-s / 0.22);
				phase += (2 * Math.PI * f * (1 + 0.32 * wobble)) / sampleRate;
				const env = Math.min(1, s / 0.004) * Math.exp(-s / 0.13);
				samples[i] +=
					env *
					(0.7 * Math.sin(phase) +
						0.5 * Math.sin(2 * phase) +
						0.25 * Math.sin(3 * phase));
			}
			t.noise({ decay: 0.012, gain: 0.4, filter: "low", freq: 900 });
		},
	},
	{
		id: "water",
		label: "Water",
		key: "F",
		soft: true,
		top: "#4db4f0",
		front: "#125a8c",
		seconds: 0.55,
		build: (t) => {
			const f = t.between(520, 760);
			t.noise({ decay: 0.004, gain: 0.25, filter: "band", freq: 2500 });
			t.chirp({
				at: 0.012,
				from: f,
				to: f * 2.1,
				glide: 0.05,
				decay: 0.045,
				gain: 0.8,
			});
			t.chirp({
				at: t.between(0.1, 0.16),
				from: f * 1.5,
				to: f * 2.8,
				glide: 0.04,
				decay: 0.028,
				gain: 0.35,
			});
		},
	},
	{
		id: "mallow",
		label: "Marshmallow",
		key: "G",
		soft: true,
		top: "#fff0f4",
		front: "#94566a",
		seconds: 0.5,
		build: (t) => {
			t.chirp({
				from: t.between(300, 360),
				to: 150,
				glide: 0.03,
				decay: 0.055,
				gain: 0.7,
			});
			t.noise({
				attack: 0.012,
				decay: 0.05,
				gain: 1.6,
				filter: "low",
				freq: 1100,
				toFreq: 450,
			});
			t.noise({
				attack: 0.04,
				decay: 0.05,
				gain: 0.07,
				filter: "band",
				freq: 1800,
			});
		},
	},
	{
		id: "soap",
		label: "Cut soap",
		key: "Z",
		top: "#c9b6f2",
		front: "#5b429c",
		seconds: 0.65,
		level: 0.85,
		build: (t) => {
			// The blade ticks through the scored cubes, then they drop
			const cuts = 11;
			for (let n = 0; n < cuts; n++) {
				t.noise({
					at: n * 0.024 + t.between(0, 0.007),
					decay: t.between(0.003, 0.006),
					gain: t.between(0.45, 0.9),
					filter: "band",
					freq: t.between(1900, 3400),
					q: 2.2,
				});
			}
			for (let n = 0; n < 5; n++) {
				const f = t.between(700, 1300);
				t.strike(
					[
						[f, 0.5, 0.01],
						[f * 2.3, 0.2, 0.005],
					],
					t.between(0.28, 0.45),
					t.between(0.4, 0.9),
				);
			}
		},
	},
	{
		id: "chalk",
		label: "Chalk",
		key: "X",
		top: "#f7a8a0",
		front: "#994036",
		seconds: 0.4,
		build: (t) => {
			const f = t.between(1000, 1300);
			t.strike([
				[f, 0.7, 0.009],
				[f * 2.1, 0.3, 0.005],
			]);
			t.noise({ decay: 0.004, gain: 0.8, filter: "band", freq: 2600 });
			t.grains({
				count: 45,
				at: 0.015,
				span: 0.23,
				freq: [1400, 4200],
				decay: [0.002, 0.006],
				gain: 0.9,
				shape: "burst",
			});
		},
	},
	{
		id: "coins",
		label: "Coins",
		key: "C",
		top: "#ffd84a",
		front: "#7d5f00",
		seconds: 0.9,
		level: 0.55,
		build: (t) => {
			let at = 0;
			for (const gain of [1, 0.6, 0.4]) {
				const f = t.between(2300, 2900);
				t.strike(
					[
						[f, 0.5, 0.11],
						[f * 1.47, 0.35, 0.08],
						[f * 2.09, 0.2, 0.05],
					],
					at,
					gain,
				);
				at += t.between(0.04, 0.09);
			}
		},
	},
	{
		id: "xylophone",
		label: "Xylophone",
		key: "V",
		tuned: true,
		top: "#fff4d6",
		front: "#a04410",
		seconds: 0.9,
		level: 0.8,
		build: (t, variant) => {
			const f = PENTATONIC[variant % PENTATONIC.length];
			t.strike([
				[f, 0.9, 0.17],
				[f * 3, 0.25, 0.06],
				[f * 6, 0.08, 0.025],
			]);
			t.noise({ decay: 0.004, gain: 0.25, filter: "low", freq: 2500 });
		},
	},
	{
		id: "soda",
		label: "Soda fizz",
		key: "B",
		top: "#7a3b22",
		front: "#4f2110",
		seconds: 1.1,
		level: 0.75,
		build: (t) => {
			t.noise({ decay: 0.006, gain: 0.9, filter: "band", freq: 2400 });
			t.strike([[620, 0.4, 0.012]]);
			t.noise({
				at: 0.02,
				attack: 0.03,
				decay: 0.16,
				gain: 0.14,
				filter: "high",
				freq: 4200,
			});
			for (let n = 0; n < 150; n++) {
				const x = t.rng() ** 1.7;
				const f = t.between(2200, 6500);
				t.chirp({
					at: 0.03 + x * 0.95,
					from: f,
					to: f * 1.2,
					glide: 0.004,
					decay: t.between(0.001, 0.004),
					gain: (1 - x) * t.between(0.05, 0.4),
				});
			}
		},
	},
];

/** One take of a pad's sound, at the sample rate it will be played at. */
export function renderPad(index: number, variant: number, sampleRate: number) {
	const pad = PADS[index];
	const take = new Take(
		sampleRate,
		pad.seconds,
		makeRng(index * 1009 + variant * 7919 + 1),
	);
	pad.build(take, variant);
	return take.finish(pad.level ?? 1);
}
