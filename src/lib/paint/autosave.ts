export type TSaveStatus = "saved" | "unsaved" | "saving" | "error";

/** Changes are saved together once there were none for this long. */
const SAVE_DELAY_MS = 3000;
/** While changes keep coming, they're saved this often. */
const MAX_WAIT_MS = 20_000;
const BUSY_RETRY_MS = 400;
const ERROR_RETRY_MS = 10_000;

type TAutosaverOptions = {
	/** Whether the painting was last put away without a final save. */
	needsFinal?: boolean;
	/**
	 * Has to read the painting before it returns. `final` is set when painting
	 * pauses or ends, so taking longer is fine.
	 */
	save: (final: boolean) => Promise<unknown>;
	/** While true, saving waits, so it can't make a stroke stutter. */
	isBusy: () => boolean;
	onStatus: (status: TSaveStatus) => void;
};

/** Saves shortly after changes stop, one save at a time. */
export class Autosaver {
	private timer: ReturnType<typeof setTimeout> | undefined;
	private dirty = false;
	/** When the oldest change that isn't saved was made. */
	private dirtySince = 0;
	/** The last save was a quick one. */
	private needsFinal: boolean;
	private running: Promise<boolean> | null = null;
	private disposed = false;

	constructor(private readonly options: TAutosaverOptions) {
		this.needsFinal = options.needsFinal ?? false;
	}

	get hasUnsaved() {
		return this.dirty || this.running !== null;
	}

	/** Call after every change. */
	touch() {
		if (!this.dirty) this.dirtySince = Date.now();
		this.dirty = true;
		if (!this.running) this.options.onStatus("unsaved");
		const longest = this.dirtySince + MAX_WAIT_MS - Date.now();
		this.schedule(Math.max(0, Math.min(SAVE_DELAY_MS, longest)));
	}

	/**
	 * Saves now. Resolves to whether everything is safely stored. Pass `final`
	 * when the painting is being put away.
	 */
	async flush(final = false): Promise<boolean> {
		clearTimeout(this.timer);
		if (this.running) await this.running;
		const needed = this.dirty || (final && this.needsFinal);
		if (!needed || this.disposed) return !this.dirty;
		this.needsFinal = !final;
		return this.run(final);
	}

	/** Stops, sending off any last changes first. */
	dispose() {
		clearTimeout(this.timer);
		if (this.disposed) return;
		this.disposed = true;
		if (!this.dirty && !this.needsFinal) return;
		// Read the canvas now; it's gone once the editor closes
		this.options
			.save(true)
			.catch((err) => console.error("Failed to save the painting", err));
	}

	private schedule(delay: number) {
		clearTimeout(this.timer);
		if (this.disposed) return;
		this.timer = setTimeout(() => {
			if (this.options.isBusy()) this.schedule(BUSY_RETRY_MS);
			else void this.flush();
		}, delay);
	}

	private run(final: boolean): Promise<boolean> {
		this.dirty = false;
		this.options.onStatus("saving");
		const running = this.options.save(final).then(
			() => {
				this.running = null;
				this.options.onStatus(this.dirty ? "unsaved" : "saved");
				return true;
			},
			(err) => {
				console.error("Failed to save the painting", err);
				this.running = null;
				this.dirty = true;
				this.dirtySince = Date.now();
				this.options.onStatus("error");
				this.schedule(ERROR_RETRY_MS);
				return false;
			},
		);
		this.running = running;
		return running;
	}
}
