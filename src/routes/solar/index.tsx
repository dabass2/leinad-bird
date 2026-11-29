import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Loading } from "#/components/Loading";
import { SolarCanvas } from "#/components/solar/SolarCanvas";
import { SolarControls } from "#/components/solar/SolarControls";
import { SolarInfoPanel } from "#/components/solar/SolarInfoPanel";
import { useViewportSize } from "#/hooks/useViewportSize";
import { planetsByDistance, type TSolarBody } from "#/lib/solar/bodies";
import { DEFAULT_SOLAR_SETTINGS } from "#/lib/solar/scene";
import { HEADER_FOOTER_CHROME_PX } from "#/lib/typers/settings";

export const Route = createFileRoute("/solar/")({
	// Snapshot of GET /rest/bodies from the Solar System OpenData API.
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
	const [selected, setSelected] = useState<TSolarBody | null>(null);
	const [viewKey, setViewKey] = useState(0);
	const byId = useMemo(() => new Map(bodies.map((b) => [b.id, b])), [bodies]);

	// Closing the info panel while following a body flies back to the overview;
	// otherwise the camera stays where it is.
	const select = (body: TSolarBody | null) => {
		if (body) {
			setSelected(body);
		} else if (selected) {
			setSelected(null);
			setFocus(null);
		}
	};
	const { height } = useViewportSize(HEADER_FOOTER_CHROME_PX);

	return (
		<main className="relative overflow-hidden bg-black" style={{ height }}>
			<h1 className="sr-only">Solar System Simulation</h1>
			<SolarCanvas
				height={height}
				planets={planets}
				bodies={bodies}
				focus={focus}
				settings={settings}
				onSelect={select}
				viewKey={viewKey}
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
					setSelected(null);
					setViewKey((k) => k + 1);
				}}
			/>
			{selected && (
				<SolarInfoPanel
					body={selected}
					byId={byId}
					focused={focus?.id === selected.id}
					onFocus={setFocus}
					onSelect={select}
				/>
			)}
		</main>
	);
}
