import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Loading } from "#/components/Loading";
import { SolarCanvas } from "#/components/solar/SolarCanvas";
import { SolarControls } from "#/components/solar/SolarControls";
import { useViewportSize } from "#/hooks/useViewportSize";
import { planetsByDistance, type TSolarBody } from "#/lib/solar/bodies";
import { DEFAULT_SOLAR_SETTINGS } from "#/lib/solar/sketch";
import { HEADER_FOOTER_CHROME_PX } from "#/lib/typers-settings";

export const Route = createFileRoute("/solar/")({
	// Snapshot of GET /rest/bodies; refresh with scripts/fetch-solar-bodies.mjs.
	loader: async () =>
		(await import("#/data/solar-bodies.json")).default.bodies as TSolarBody[],
	pendingComponent: Loading,
	component: Solar,
	ssr: false,
});

function Solar() {
	const bodies = Route.useLoaderData();
	const planets = planetsByDistance(bodies);
	const [settings, setSettings] = useState(DEFAULT_SOLAR_SETTINGS);
	const [focus, setFocus] = useState<TSolarBody | null>(null);
	const { width, height } = useViewportSize(HEADER_FOOTER_CHROME_PX);

	return (
		<main className="relative overflow-hidden bg-black" style={{ height }}>
			<h1 className="sr-only">Solar System Simulation</h1>
			<SolarCanvas
				width={width}
				height={height}
				planets={planets}
				focus={focus}
				settings={settings}
			/>
			<SolarControls
				settings={settings}
				onSettingsChange={setSettings}
				bodies={bodies}
				focus={focus}
				onFocus={setFocus}
				onReset={() => {
					setSettings(DEFAULT_SOLAR_SETTINGS);
					setFocus(null);
				}}
			/>
		</main>
	);
}
