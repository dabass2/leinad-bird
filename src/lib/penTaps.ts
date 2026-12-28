import type { Touch, TouchEvent } from "react";

/**
 * Put on a dialog's content as `onTouchMove`, so its buttons can be tapped with
 * an Apple Pencil.
 *
 * Radix locks scrolling with a listener on the document that cancels every
 * touchmove a dialog has no room to scroll for. A finger tap has none, but a
 * pencil reports moves even while it's held still, and Safari doesn't click
 * once one is canceled. The page behind stays put: its overflow is hidden too.
 */
export function allowPenTaps(e: TouchEvent) {
	// Only Safari has `touchType`
	const touch = e.changedTouches[0] as
		| (Touch & { touchType?: "direct" | "stylus" })
		| undefined;
	if (touch?.touchType === "stylus") e.stopPropagation();
}
