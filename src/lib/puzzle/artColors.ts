import type { Theme } from "#/lib/theme";

/** Mixes a #rrggbb colour with black. Plain hex, as WebGL and old browsers need. */
function darken(hex: string, amount: number) {
	const channels = [1, 3, 5].map((at) =>
		Math.round(Number.parseInt(hex.slice(at, at + 2), 16) * (1 - amount))
			.toString(16)
			.padStart(2, "0"),
	);
	return `#${channels.join("")}`;
}

/** The page and table colour, and a deeper one for the board, menus and buttons. */
export function artColors(color: string, theme: Theme) {
	const ground = theme === "dark" ? darken(color, 0.45) : color;
	return { ground, well: darken(ground, 0.42) };
}
