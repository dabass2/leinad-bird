import { useEffect, useState } from "react";
import { BRUSHES } from "#/lib/paint/brushes";
import type { TBrushId, TBrushSettings } from "#/types/paint";

const STORAGE_KEY = "paint-prefs";

export type TPaintPrefs = {
	brush: TBrushId;
	tools: Record<TBrushId | "eraser", TBrushSettings>;
	smoothing: number;
};

const DEFAULTS: TPaintPrefs = {
	brush: "pen",
	tools: {
		...(Object.fromEntries(
			BRUSHES.map(({ id, defaults }) => [id, defaults]),
		) as Record<TBrushId, TBrushSettings>),
		eraser: { size: 60, opacity: 1 },
	},
	smoothing: 0.4,
};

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
			tools,
			smoothing:
				typeof stored.smoothing === "number"
					? stored.smoothing
					: DEFAULTS.smoothing,
		};
	} catch {
		return DEFAULTS;
	}
}

/** Brush choices, remembered in this browser between visits. */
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
	};
}
