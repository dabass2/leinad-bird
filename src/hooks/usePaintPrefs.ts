import { useEffect, useState } from "react";
import { BRUSHES } from "#/lib/paint/brushes";
import { parseHex } from "#/lib/paint/color";
import type { TBrushId, TBrushSettings } from "#/types/paint";

const STORAGE_KEY = "paint-prefs";
const MAX_RECENT_COLORS = 9;
const MAX_SAVED_COLORS = 36;

export type TPaintPrefs = {
	brush: TBrushId;
	color: string;
	tools: Record<TBrushId | "eraser", TBrushSettings>;
	smoothing: number;
	recentColors: string[];
	savedColors: string[];
};

const DEFAULTS: TPaintPrefs = {
	brush: "pen",
	color: "#d7263d",
	tools: {
		...(Object.fromEntries(
			BRUSHES.map(({ id, defaults }) => [id, defaults]),
		) as Record<TBrushId, TBrushSettings>),
		eraser: { size: 60, opacity: 1 },
	},
	smoothing: 0.4,
	recentColors: [],
	savedColors: [],
};

const colorList = (value: unknown) =>
	Array.isArray(value)
		? value.flatMap((v) => (typeof v === "string" && parseHex(v)) || [])
		: [];

function loadPrefs(): TPaintPrefs {
	try {
		const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
		const tools = { ...DEFAULTS.tools };
		for (const id of Object.keys(tools) as (keyof typeof tools)[]) {
			const { size, opacity } = stored.tools?.[id] ?? {};
			if (size > 0 && opacity > 0) tools[id] = { size, opacity };
		}
		return {
			brush: BRUSHES.some(({ id }) => id === stored.brush)
				? stored.brush
				: DEFAULTS.brush,
			color: parseHex(String(stored.color)) ?? DEFAULTS.color,
			tools,
			smoothing:
				typeof stored.smoothing === "number"
					? stored.smoothing
					: DEFAULTS.smoothing,
			recentColors: colorList(stored.recentColors),
			savedColors: colorList(stored.savedColors),
		};
	} catch {
		return DEFAULTS;
	}
}

/** Brush and color choices, remembered in this browser between visits. */
export function usePaintPrefs() {
	const [prefs, setPrefs] = useState(loadPrefs);

	useEffect(() => {
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
		} catch {
			// storage unavailable; the choices just won't persist
		}
	}, [prefs]);

	const update = (changes: Partial<TPaintPrefs>) =>
		setPrefs((prev) => ({ ...prev, ...changes }));

	return {
		prefs,
		update,
		updateTool: (
			tool: keyof TPaintPrefs["tools"],
			change: (settings: TBrushSettings) => Partial<TBrushSettings>,
		) =>
			setPrefs((prev) => {
				const settings = prev.tools[tool];
				return {
					...prev,
					tools: {
						...prev.tools,
						[tool]: { ...settings, ...change(settings) },
					},
				};
			}),
		addRecentColor: (color: string) =>
			setPrefs((prev) =>
				prev.recentColors[0] === color
					? prev
					: {
							...prev,
							recentColors: [
								color,
								...prev.recentColors.filter((c) => c !== color),
							].slice(0, MAX_RECENT_COLORS),
						},
			),
		toggleSavedColor: (color: string) =>
			setPrefs((prev) => ({
				...prev,
				savedColors: prev.savedColors.includes(color)
					? prev.savedColors.filter((c) => c !== color)
					: [...prev.savedColors, color].slice(-MAX_SAVED_COLORS),
			})),
	};
}
