import type p5 from "p5";
import { useEffect, useRef } from "react";
import { createSolarSketch, type TSketchState } from "#/lib/solar/sketch";

/** Hosts the p5 WEBGL sketch; the sketch reads the latest props every frame. */
export function SolarCanvas(state: TSketchState) {
	const hostRef = useRef<HTMLDivElement>(null);
	const stateRef = useRef(state);

	useEffect(() => {
		stateRef.current = state;
	});

	useEffect(() => {
		let instance: p5 | undefined;
		let cancelled = false;
		// p5 touches `window` on import, so load it only in the browser.
		import("p5").then(({ default: P5 }) => {
			if (cancelled || !hostRef.current) return;
			instance = new P5(
				createSolarSketch(() => stateRef.current),
				hostRef.current,
			);
		});
		return () => {
			cancelled = true;
			instance?.remove();
		};
	}, []);

	return (
		<div
			ref={hostRef}
			className="absolute inset-0 cursor-grab active:cursor-grabbing [&_canvas]:block"
		/>
	);
}
