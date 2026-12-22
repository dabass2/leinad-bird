import type { TPaintDocument } from "#/types/paint";

export type TSaveStatus = "saved" | "unsaved" | "saving" | "error";

const SAVE_DELAY_MS = 1500;
const BUSY_RETRY_MS = 400;
const ERROR_RETRY_MS = 10_000;

let latestSave: Promise<unknown> = Promise.resolve();

/** Resolves once saves already under way are done, so a reload sees them. */
export const waitForSaves = () => latestSave.then(() => undefined);

type TAutosaverOptions = {
	getDocument: () => TPaintDocument;
	save: (doc: TPaintDocument) => Promise<unknown>;
	/** While true, saving waits: reading the canvas would stutter a stroke. */
	isBusy: () => boolean;
	onStatus: (status: TSaveStatus) => void;
};

/** Saves shortly after changes stop, one save at a time. */
export class Autosaver {
	private timer: ReturnType<typeof setTimeout> | undefined;
	private dirty = false;
	private running: Promise<boolean> | null = null;
	private disposed = false;

	constructor(private readonly options: TAutosaverOptions) {}

	get hasUnsaved() {
		return this.dirty || this.running !== null;
	}

	/** Call after every change. */
	touch() {
		this.dirty = true;
		if (!this.running) this.options.onStatus("unsaved");
		this.schedule(SAVE_DELAY_MS);
	}

	/** Saves now. Resolves to whether everything is safely stored. */
	async flush(): Promise<boolean> {
		clearTimeout(this.timer);
		if (this.running) await this.running;
		if (!this.dirty || this.disposed) return !this.dirty;
		return this.run(this.options.getDocument());
	}

	/** Stops, sending off any last changes first. */
	dispose() {
		clearTimeout(this.timer);
		if (this.disposed) return;
		this.disposed = true;
		if (!this.dirty) return;
		// Read the canvas now; it's gone once the editor closes
		const doc = this.options.getDocument();
		const previous = this.running ?? Promise.resolve(true);
		latestSave = previous
			.then(() => this.options.save(doc))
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

	private run(doc: TPaintDocument): Promise<boolean> {
		this.dirty = false;
		this.options.onStatus("saving");
		const running = this.options.save(doc).then(
			() => {
				this.running = null;
				this.options.onStatus(this.dirty ? "unsaved" : "saved");
				return true;
			},
			(err) => {
				console.error("Failed to save the painting", err);
				this.running = null;
				this.dirty = true;
				this.options.onStatus("error");
				this.schedule(ERROR_RETRY_MS);
				return false;
			},
		);
		this.running = running;
		latestSave = running;
		return running;
	}
}
