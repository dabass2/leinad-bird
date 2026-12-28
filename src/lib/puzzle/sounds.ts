import playfulUrl from "#/assets/puzzle/sounds/playful.wav?url";
import realisticUrl from "#/assets/puzzle/sounds/realistic.wav?url";
import { SOUND_CUES, type TSoundCue, type TSoundStyle } from "./soundCues";

export type TSoundSetting = TSoundStyle | "off";

/** Named after their contents, as old sounds with new cues would be garbled */
const SOUND_URLS: Record<TSoundStyle, string> = {
	playful: playfulUrl,
	realistic: realisticUrl,
};

const SETTING_KEY = "puzzle-sounds";
const DEFAULT_SETTING: TSoundSetting = "playful";

/** Fits this close together climb the scale in the playful style */
const STREAK_MS = 12_000;
/** A sound that would come later than this after its cause is skipped */
const MAX_LATE_MS = 400;
/** Slower than this, in CSS px per ms, a held piece makes no sound */
const SLIDE_MIN = 0.03;
/** At this speed sliding is at its loudest */
const SLIDE_FULL = 1.4;
/** iOS only allows sound from a finished tap; the others cover the rest */
const UNLOCK_EVENTS = ["pointerdown", "pointerup", "touchend", "keydown"];

const isSetting = (value: unknown): value is TSoundSetting =>
	value === "playful" || value === "realistic" || value === "off";

export function loadSoundSetting(): TSoundSetting {
	try {
		const saved = localStorage.getItem(SETTING_KEY);
		return isSetting(saved) ? saved : DEFAULT_SETTING;
	} catch {
		return DEFAULT_SETTING;
	}
}

export function saveSoundSetting(setting: TSoundSetting) {
	try {
		localStorage.setItem(SETTING_KEY, setting);
	} catch {
		// Private browsing: it just won't be remembered
	}
}

/** Counts fits in a row, as steps up a scale that stops at the top. */
export function createStreak(steps: number) {
	let step = 0;
	let lastAt = Number.NEGATIVE_INFINITY;
	return (now: number) => {
		step = now - lastAt < STREAK_MS ? Math.min(steps - 1, step + 1) : 0;
		lastAt = now;
		return step;
	};
}

/** Loudness of a sliding piece, 0–1, from its speed in CSS px per ms. */
export const slideLevel = (speed: number) =>
	speed < SLIDE_MIN ? 0 : Math.min(1, speed / SLIDE_FULL) ** 0.7;

/** Plays the board's sounds. Every sound of a style comes from a single file. */
export class PuzzleSounds {
	private context: AudioContext | null = null;
	private readonly buffers = new Map<TSoundStyle, Promise<AudioBuffer>>();
	private buffer: AudioBuffer | null = null;
	private style: TSoundSetting = "off";
	private readonly abort = new AbortController();
	private readonly lastTake = new Map<TSoundCue, number>();
	private readonly nextStep = createStreak(SOUND_CUES.playful.join.length);
	private sliding: { source: AudioBufferSourceNode; gain: GainNode } | null =
		null;

	constructor(setting: TSoundSetting) {
		const { signal } = this.abort;
		for (const type of UNLOCK_EVENTS) {
			window.addEventListener(type, this.unlock, {
				signal,
				capture: true,
				passive: true,
			});
		}
		this.setStyle(setting);
	}

	destroy() {
		this.abort.abort();
		this.context?.close().catch(() => {});
		this.context = null;
	}

	setStyle(setting: TSoundSetting) {
		this.slide(null);
		this.style = setting;
		this.buffer = null;
		if (setting === "off") return;
		this.load(setting)
			.then((buffer) => {
				if (this.style === setting) this.buffer = buffer;
			})
			.catch((err) => {
				if (this.abort.signal.aborted) return;
				// The puzzle plays fine without; picking the style again retries
				this.buffers.delete(setting);
				console.error("Failed to load the puzzle sounds", err);
			});
	}

	/** `pieces` is how many move together; bigger sections land heavier. */
	play(cue: Exclude<TSoundCue, "slide">, pieces = 1) {
		const { style } = this;
		if (style === "off") return;
		const isFit = cue === "join" || cue === "place";
		const step = isFit ? this.nextStep(performance.now()) : 0;
		const takes = SOUND_CUES[style][cue];
		const take =
			isFit && style === "playful" ? step : this.pickTake(cue, takes.length);
		const rate = cue === "drop" ? Math.max(0.82, 1.03 - 0.03 * pieces) : 1;

		if (this.context?.state === "running" && this.buffer) {
			this.start(this.buffer, takes[take], rate);
			return;
		}
		const askedAt = performance.now();
		Promise.all([this.load(style), this.unlock()])
			.then(([buffer]) => {
				const isLate = performance.now() - askedAt > MAX_LATE_MS;
				if (isLate || this.style !== style) return;
				if (this.context?.state === "running") {
					this.start(buffer, takes[take], rate);
				}
			})
			// setStyle reports it
			.catch(() => {});
	}

	/** Call as a held piece moves, then with null. Resting fades it out too. */
	slide(speed: number | null) {
		const { context, buffer, style } = this;
		if (!context) return;
		const now = context.currentTime;
		if (speed === null) {
			if (!this.sliding) return;
			const { source, gain } = this.sliding;
			this.sliding = null;
			gain.gain.cancelScheduledValues(now);
			gain.gain.setTargetAtTime(0, now, 0.03);
			source.stop(now + 0.25);
			return;
		}
		if (style === "off" || !buffer || context.state !== "running") return;
		const level = slideLevel(speed);
		if (!level) return;
		this.sliding ??= this.startSliding(context, buffer, style);
		const { source, gain } = this.sliding;
		gain.gain.cancelScheduledValues(now);
		gain.gain.setTargetAtTime(level, now, 0.025);
		gain.gain.setTargetAtTime(0, now + 0.07, 0.05);
		source.playbackRate.setTargetAtTime(0.85 + level * 0.4, now, 0.05);
	}

	private startSliding(
		context: AudioContext,
		buffer: AudioBuffer,
		style: TSoundStyle,
	) {
		const [[start, length]] = SOUND_CUES[style].slide;
		const source = context.createBufferSource();
		const gain = context.createGain();
		source.buffer = buffer;
		source.loop = true;
		source.loopStart = start;
		source.loopEnd = start + length;
		gain.gain.value = 0;
		source.connect(gain).connect(context.destination);
		source.start(0, start + Math.random() * length);
		return { source, gain };
	}

	private start(
		buffer: AudioBuffer,
		[start, length]: [number, number],
		rate: number,
	) {
		if (!this.context) return;
		const source = this.context.createBufferSource();
		source.buffer = buffer;
		source.playbackRate.value = rate;
		source.connect(this.context.destination);
		source.start(0, start, length);
	}

	/** A random variation, never the same one twice in a row. */
	private pickTake(cue: TSoundCue, count: number) {
		let take = Math.floor(Math.random() * count);
		if (count > 1 && take === this.lastTake.get(cue)) take = (take + 1) % count;
		this.lastTake.set(cue, take);
		return take;
	}

	private getContext() {
		if (!this.context) {
			// Plays along with music, and stays quiet in Silent Mode. Safari only.
			const { audioSession } = navigator as { audioSession?: { type: string } };
			if (audioSession) audioSession.type = "ambient";
			this.context = new AudioContext({ latencyHint: "interactive" });
		}
		return this.context;
	}

	/** iOS also interrupts the sound for calls and app switches. */
	private unlock = async () => {
		const { context } = this;
		if (!context || context.state === "running") return;
		// Refused until the browser counts a gesture as finished
		await context.resume().catch(() => {});
	};

	private load(style: TSoundStyle) {
		let loading = this.buffers.get(style);
		if (!loading) {
			loading = this.fetchBuffer(style);
			this.buffers.set(style, loading);
		}
		return loading;
	}

	private async fetchBuffer(style: TSoundStyle) {
		const res = await fetch(SOUND_URLS[style], {
			signal: this.abort.signal,
		});
		if (!res.ok) throw new Error(`Sounds responded with ${res.status}`);
		return this.getContext().decodeAudioData(await res.arrayBuffer());
	}
}
