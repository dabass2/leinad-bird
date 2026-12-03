import { z } from "zod";
import { loadData } from "./data";

/** Global battle settings, from settings.json (ADR 0002). */
export const settingsSchema = z.object({
	/**
	 * Simulation ticks per second. This is also the attack rate: every tick,
	 * units in range of an enemy deal a tick's share of their damage
	 * (ADR 0010).
	 */
	ticksPerSecond: z.number().positive().default(10),
	/** Morale a unit loses each second it's in combat (ADR 0009). */
	moraleLossPerSecond: z.number().min(0).default(8),
});
export type Settings = z.infer<typeof settingsSchema>;

/** Settings with every value at its default. */
export const DEFAULT_SETTINGS: Settings = settingsSchema.parse({});

/** Seconds of battle in one tick. */
export const tickSeconds = (settings: Settings) => 1 / settings.ticksPerSecond;

export function loadSettings(url = "/battle/settings.json"): Promise<Settings> {
	return loadData(settingsSchema, url);
}
