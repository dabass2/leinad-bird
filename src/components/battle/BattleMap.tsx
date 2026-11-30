import { Link } from "@tanstack/react-router";
import { ArrowLeft, Pencil } from "lucide-react";
import { Application, Container } from "pixi.js";
import { useEffect, useRef, useState } from "react";
import { Button } from "#/components/ui/button";
import { loadRules } from "#/lib/battle/map";
import { MapView, UnitsView } from "#/lib/battle/render";
import { createUnits, loadScenario, type Team } from "#/lib/battle/scenario";
import { loadUnitTypes } from "#/lib/battle/units";

const SCENARIO = "test-battle";

type Loaded = {
	name: string;
	mapName: string;
	teams: { team: Team; units: number }[];
};

export function BattleMap() {
	const hostRef = useRef<HTMLDivElement>(null);
	const [loaded, setLoaded] = useState<Loaded | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		const host = hostRef.current;
		if (!host) return;
		const app = new Application();
		const ready = app.init({
			resizeTo: host,
			backgroundAlpha: 0,
			antialias: true,
			autoDensity: true,
			resolution: window.devicePixelRatio || 1,
		});
		let cancelled = false;

		(async () => {
			const [rules, unitTypes] = await Promise.all([
				loadRules(),
				loadUnitTypes(),
			]);
			const { scenario, map } = await loadScenario(SCENARIO, rules, unitTypes);
			await ready;
			if (cancelled) return;
			host.appendChild(app.canvas);

			const units = createUnits(scenario, unitTypes);
			const unitsView = new UnitsView(units, scenario.teams, unitTypes);
			// Everything lives in `world`, in tile units; moving or scaling it
			// is the camera. For now it just fits the whole map.
			const world = new Container();
			world.addChild(new MapView(map, rules).container, unitsView.container);
			app.stage.addChild(world);

			const mapWidth = map.width;
			const mapHeight = map.height;
			const fitToScreen = () => {
				const { width, height } = app.screen;
				const scale = Math.min(width / mapWidth, height / mapHeight);
				world.scale.set(scale);
				world.position.set(
					(width - mapWidth * scale) / 2,
					(height - mapHeight * scale) / 2,
				);
				unitsView.setZoom(scale);
			};
			fitToScreen();
			app.renderer.on("resize", fitToScreen);
			setLoaded({
				name: scenario.name,
				mapName: map.name,
				teams: scenario.teams.map((team) => ({
					team,
					units: units.filter((u) => u.team === team.id).length,
				})),
			});
		})().catch((e: unknown) => {
			if (!cancelled) setError(e instanceof Error ? e.message : String(e));
		});

		return () => {
			cancelled = true;
			// Pixi can't be destroyed mid-init, so wait for init to settle first.
			ready.then(
				() => app.destroy(true, { children: true }),
				() => {},
			);
		};
	}, []);

	return (
		<main className="page-wrap px-4 pt-6 pb-10">
			<Link
				to="/games"
				className="inline-flex items-center gap-1 text-sm font-semibold text-(--sea-ink-soft)! no-underline hover:underline"
			>
				<ArrowLeft className="size-4" /> All games
			</Link>

			<header className="mt-3 mb-4 flex flex-wrap items-end justify-between gap-3">
				<div>
					<h1 className="m-0 text-4xl font-extrabold tracking-tight text-(--sea-ink)">
						{loaded?.name ?? "Battle"}
					</h1>
					{loaded && (
						<p className="mt-1 mb-0 text-sm text-(--sea-ink-soft)">
							On {loaded.mapName}
						</p>
					)}
				</div>
				<Button asChild variant="outline">
					<Link to="/games/battle-editor">
						<Pencil /> Map editor
					</Link>
				</Button>
			</header>

			{error && (
				<p className="mt-0 mb-4 rounded-lg border border-(--danger-line) bg-(--danger-soft) px-3 py-2 text-sm text-(--sea-ink)">
					{error}
				</p>
			)}

			<div
				ref={hostRef}
				className="h-[70vh] min-h-80 w-full overflow-hidden rounded-2xl border border-(--game-line)"
			/>

			{loaded && (
				<ul className="mt-3 mb-0 flex list-none flex-wrap gap-x-5 gap-y-1 p-0 text-sm text-(--sea-ink-soft)">
					{loaded.teams.map(({ team, units }) => (
						<li key={team.id} className="inline-flex items-center gap-1.5">
							<span
								className="inline-block h-2.5 w-3.5 rounded-[2px] border border-black/40"
								style={{ backgroundColor: team.color }}
							/>
							<span className="font-semibold text-(--sea-ink)">
								{team.name}
							</span>
							{units} {units === 1 ? "unit" : "units"}
						</li>
					))}
				</ul>
			)}
		</main>
	);
}
