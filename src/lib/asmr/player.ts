import { PADS, renderPad, VARIANTS } from "./pads";

type Press = { index: number; pan: number };

/** Plays the pads. Makes no AudioContext until the first press. */
export class AsmrPlayer {
	private context: AudioContext | null = null;
	private input: GainNode | null = null;
	private volume: GainNode | null = null;
	private level = 0;
	private buffers = new Map<string, AudioBuffer>();
	private lastVariant = new Map<number, number>();
	/** The latest press made before the browser let us make noise. */
	private waiting: Press | null = null;

	constructor(level: number) {
		this.level = level;
	}

	setVolume(level: number) {
		this.level = level;
		if (this.context && this.volume) {
			this.volume.gain.setTargetAtTime(level, this.context.currentTime, 0.02);
		}
	}

	/** Pan runs from -1, the left ear, to 1. */
	play(index: number, pan: number) {
		const context = this.open();
		if (context.state !== "running") {
			this.waiting = { index, pan };
			this.unlock();
			return;
		}
		this.start(context, { index, pan });
	}

	/**
	 * Browsers only allow sound from certain events: for touch it's the finger
	 * lifting, not landing, so this has to be called from there too.
	 */
	unlock() {
		const { context } = this;
		if (!context || context.state === "running") return;
		context.resume().then(
			() => {
				const press = this.waiting;
				this.waiting = null;
				if (press && context.state === "running") this.start(context, press);
			},
			// Closed because the page was left
			() => {},
		);
	}

	close() {
		this.context?.close();
		this.context = null;
		this.waiting = null;
		this.buffers.clear();
	}

	private open() {
		if (this.context) return this.context;

		// Otherwise an iPhone's silent switch mutes the page
		const { audioSession } = navigator as Navigator & {
			audioSession?: { type: string };
		};
		if (audioSession) audioSession.type = "playback";

		const context = new AudioContext({ latencyHint: "interactive" });
		const input = context.createGain();
		const volume = context.createGain();
		volume.gain.value = this.level;

		// Evens out fast drags, where a lot of sounds overlap
		const limiter = context.createDynamicsCompressor();
		limiter.threshold.value = -10;
		limiter.ratio.value = 8;
		limiter.attack.value = 0.002;
		limiter.release.value = 0.12;

		// A little of a small room, so the sounds aren't bone dry
		const room = context.createConvolver();
		room.buffer = roomImpulse(context);
		const wet = context.createGain();
		wet.gain.value = 0.16;

		input.connect(limiter);
		input.connect(room).connect(wet).connect(limiter);
		limiter.connect(volume).connect(context.destination);

		this.context = context;
		this.input = input;
		this.volume = volume;
		return context;
	}

	private start(context: AudioContext, { index, pan }: Press) {
		if (!this.input) return;
		// Any take but the one just heard
		const last = this.lastVariant.get(index) ?? 0;
		const skip = 1 + Math.floor(Math.random() * (VARIANTS - 1));
		const variant = (last + skip) % VARIANTS;
		this.lastVariant.set(index, variant);

		const source = context.createBufferSource();
		source.buffer = this.buffer(context, index, variant);
		if (!PADS[index].tuned) {
			source.playbackRate.value = 0.96 + Math.random() * 0.08;
		}
		const panner = context.createStereoPanner();
		panner.pan.value = pan;
		source.connect(panner).connect(this.input);
		source.start();
	}

	private buffer(context: AudioContext, index: number, variant: number) {
		const key = `${index}:${variant}`;
		let buffer = this.buffers.get(key);
		if (!buffer) {
			const samples = renderPad(index, variant, context.sampleRate);
			buffer = context.createBuffer(1, samples.length, context.sampleRate);
			buffer.copyToChannel(samples, 0);
			this.buffers.set(key, buffer);
		}
		return buffer;
	}
}

function roomImpulse(context: AudioContext) {
	const length = Math.floor(context.sampleRate * 0.45);
	const buffer = context.createBuffer(2, length, context.sampleRate);
	for (let channel = 0; channel < 2; channel++) {
		const data = buffer.getChannelData(channel);
		let soft = 0;
		for (let i = 0; i < length; i++) {
			const decay = Math.exp(-i / (context.sampleRate * 0.08));
			// Smoothed noise, as rooms swallow the highs
			soft += 0.35 * (Math.random() * 2 - 1 - soft);
			data[i] = soft * decay;
		}
	}
	return buffer;
}
