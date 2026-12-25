import { useLayoutEffect } from "react";

/**
 * Gives the whole page the puzzle colours in styles.css. They go on <body> so
 * that the site header and portaled dialogs pick them up too.
 */
export function usePuzzleTheme() {
	useLayoutEffect(() => {
		document.body.classList.add("puzzle-page");
		return () => document.body.classList.remove("puzzle-page");
	}, []);
}
