import { useEffect, useLayoutEffect } from "react";
import { useTheme } from "#/hooks/useTheme";
import { artColors } from "#/lib/puzzle/artColors";

/** Colours the whole page, site header included, to go with a painting. */
export function useArtTheme(color: string) {
	const { theme } = useTheme();
	const { ground, well } = artColors(color, theme);

	useLayoutEffect(() => {
		const { classList, style } = document.body;
		classList.add("puzzle-art");
		style.setProperty("--art-ground", ground);
		style.setProperty("--art-well", well);
		return () => {
			classList.remove("puzzle-art");
			style.removeProperty("--art-ground");
			style.removeProperty("--art-well");
		};
	}, [ground, well]);

	// Fades between paintings, but not from the site's own colours on arrival
	useEffect(() => {
		const { body } = document;
		// Settles the first colour, or adding the transition would fade it in too
		void getComputedStyle(body).backgroundColor;
		body.classList.add("puzzle-art-fades");
		return () => body.classList.remove("puzzle-art-fades");
	}, []);

	return { ground, well };
}
