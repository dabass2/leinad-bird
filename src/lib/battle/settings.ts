import { fetchJson } from "./map";

/** Global battle settings, from settings.json (ADR 0002). */
export interface Settings {
	/**
	 * Simulation ticks per second. This is also the attack rate: every tick,
	 * units in range of an enemy deal a tick's share of their damage
	 * (ADR 0010).
	 */
	ticksPerSecond: number;
	/** Morale a unit loses each second it's in combat (ADR 0009). */
	moraleLossPerSecond: number;
}

export const DEFAULT_SETTINGS: Settings = {
	ticksPerSecond: 10,
	moraleLossPerSecond: 8,
};

/** Seconds of battle in one tick. */
export const tickSeconds = (settings: Settings) => 1 / settings.ticksPerSecond;

export async function loadSettings(
	url = "/battle/settings.json",
): Promise<Settings> {
	return { ...DEFAULT_SETTINGS, ...(await fetchJson<Partial<Settings>>(url)) };
}
