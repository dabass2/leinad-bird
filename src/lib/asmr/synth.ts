/** Small pieces of physical-sounding noise that the block sounds are built from. */

export type Rng = () => number;

/** Mulberry32, so that a given take of a sound always comes out the same. */
export function makeRng(seed: number): Rng {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

type NoiseOptions = {
	at?: number;
	attack?: number;
	/** Time for the level to fall to about a third, in seconds. */
	decay: number;
	gain: number;
	filter: "low" | "band" | "high";
	/** Filter frequency, and where it slides to over the sound. */
	freq: number;
	toFreq?: number;
	q?: number;
};

type ChirpOptions = {
	at?: number;
	from: number;
	to: number;
	/** How quickly the pitch gets from one to the other, in seconds. */
	glide: number;
	decay: number;
	gain: number;
};

type GrainOptions = {
	count: number;
	at?: number;
	span: number;
	freq: [number, number];
	decay: [number, number];
	gain: number;
	q?: number;
	/** "swell" is a footstep pressing in, "burst" starts loud and thins out. */
	shape: "swell" | "burst";
};

/** Frequency, level, decay in seconds. */
export type Mode = [freq: number, gain: number, decay: number];

export class Take {
	readonly samples: Float32Array<ArrayBuffer>;

	constructor(
		readonly sampleRate: number,
		seconds: number,
		readonly rng: Rng,
	) {
		this.samples = new Float32Array(Math.ceil(seconds * sampleRate));
	}

	between(low: number, high: number) {
		return low + (high - low) * this.rng();
	}

	/** Something solid being struck: a handful of decaying tones. */
	strike(modes: Mode[], at = 0, gain = 1) {
		const { samples, sampleRate } = this;
		const start = Math.floor(at * sampleRate);
		for (const [freq, level, decay] of modes) {
			const end = Math.min(samples.length, start + decay * 8 * sampleRate);
			const step = (2 * Math.PI * freq) / sampleRate;
			for (let i = start; i < end; i++) {
				const t = (i - start) / sampleRate;
				const attack = Math.min(1, t / 0.0006);
				samples[i] +=
					gain *
					level *
					attack *
					Math.exp(-t / decay) *
					Math.sin(step * (i - start));
			}
		}
	}

	/** Filtered noise with one attack and one decay. */
	noise({
		at = 0,
		attack = 0.0005,
		decay,
		gain,
		filter,
		freq,
		toFreq = freq,
		q = 0.8,
	}: NoiseOptions) {
		const { samples, sampleRate, rng } = this;
		const start = Math.floor(at * sampleRate);
		const length = (attack + decay * 7) * sampleRate;
		const end = Math.min(samples.length, start + length);
		const k = 1 / q;
		let s1 = 0;
		let s2 = 0;
		for (let i = start; i < end; i++) {
			const t = (i - start) / sampleRate;
			const f = freq + (toFreq - freq) * Math.min(1, t / (attack + decay * 2));
			// State variable filter, which stays stable while its frequency moves
			const g = Math.tan(Math.PI * Math.min(0.45, f / sampleRate));
			const input = rng() * 2 - 1;
			const high = (input - (g + k) * s1 - s2) / (1 + g * (g + k));
			const band = g * high + s1;
			s1 = g * high + band;
			const low = g * band + s2;
			s2 = g * band + low;
			const out = filter === "low" ? low : filter === "high" ? high : band * k;
			const env = t < attack ? t / attack : Math.exp(-(t - attack) / decay);
			samples[i] += gain * env * out;
		}
	}

	/** A sliding tone. Short and rising, it's a bubble. */
	chirp({ at = 0, from, to, glide, decay, gain }: ChirpOptions) {
		const { samples, sampleRate } = this;
		const start = Math.floor(at * sampleRate);
		const end = Math.min(samples.length, start + decay * 8 * sampleRate);
		let phase = 0;
		for (let i = start; i < end; i++) {
			const t = (i - start) / sampleRate;
			const f = to + (from - to) * Math.exp(-t / glide);
			phase += (2 * Math.PI * f) / sampleRate;
			const attack = Math.min(1, t / 0.002);
			samples[i] += gain * attack * Math.exp(-t / decay) * Math.sin(phase);
		}
	}

	/** Lots of tiny crunches: snow, leaves, sand. */
	grains({
		count,
		at = 0,
		span,
		freq,
		decay,
		gain,
		q = 1.5,
		shape,
	}: GrainOptions) {
		for (let n = 0; n < count; n++) {
			const x = shape === "burst" ? this.rng() ** 2 : this.rng();
			const level = shape === "burst" ? 1 - x * 0.7 : Math.sin(Math.PI * x);
			this.noise({
				at: at + x * span,
				decay: this.between(...decay),
				// Mostly quiet grains and a few loud ones, as real crunches are
				gain: gain * level * (0.15 + this.rng() ** 3),
				filter: "band",
				freq: this.between(...freq),
				q,
			});
		}
	}

	/**
	 * Levels the take by its loudest 50ms, so that a short tick and a long
	 * crunch sit at a similar volume, and fades the end so it can't click.
	 */
	finish(level: number) {
		const { samples, sampleRate } = this;
		const size = Math.floor(sampleRate * 0.05);
		let peak = 0;
		let sum = 0;
		let loudest = 0;
		for (let i = 0; i < samples.length; i++) {
			peak = Math.max(peak, Math.abs(samples[i]));
			sum += samples[i] ** 2;
			if (i >= size) sum -= samples[i - size] ** 2;
			loudest = Math.max(loudest, sum);
		}
		const rms = Math.sqrt(loudest / size);
		const gain = rms > 0 ? Math.min((0.14 * level) / rms, 0.85 / peak) : 0;
		const fade = Math.floor(sampleRate * 0.02);
		for (let i = 0; i < samples.length; i++) {
			const left = samples.length - 1 - i;
			samples[i] *= gain * Math.min(1, left / fade);
		}
		return samples;
	}
}
