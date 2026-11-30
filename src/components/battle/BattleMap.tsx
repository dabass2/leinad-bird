import { Link } from "@tanstack/react-router";
import { ArrowLeft, Pause, Pencil, Play, RotateCcw } from "lucide-react";
import { Application, Container } from "pixi.js";
import { useEffect, useRef, useState } from "react";
import { Button } from "#/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group";
import { orderStop } from "#/lib/battle/commands";
import { loadRules, TILE_METERS } from "#/lib/battle/map";
import { MapView, UnitsView } from "#/lib/battle/render";
import {
	createUnits,
	loadScenario,
	type Team,
	type Unit,
} from "#/lib/battle/scenario";
import {
	type Battle,
	createBattle,
	STEP_SECONDS,
	stepBattle,
} from "#/lib/battle/simulation";
import { loadUnitTypes } from "#/lib/battle/units";
import { createRng, randomSeed } from "#/lib/games/engine";
import { BattleControls } from "./BattleControls";

const SCENARIO = "test-battle";
/** How many times faster than real time the battle can run. */
const SPEEDS = [1, 5, 20] as const;
type Speed = (typeof SPEEDS)[number];

type Status = {
	name: string;
	mapName: string;
	/** Seconds of battle so far, rounded down. */
	time: number;
	teams: { team: Team; units: number }[];
	result: Battle["result"];
};

/** The team picker's value for letting the AI run every team. */
const WATCH = "watch";

const clock = (seconds: number) =>
	`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export function BattleMap() {
	const hostRef = useRef<HTMLDivElement>(null);
	const [status, setStatus] = useState<Status | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [playing, setPlaying] = useState(true);
	const [speed, setSpeed] = useState<Speed>(5);
	const [playerTeam, setPlayerTeam] = useState<string | null>(null);
	/** What's selected, as counts per unit type name ("2 Spearman"). */
	const [selection, setSelection] = useState<string[]>([]);

	// The game loop runs outside React; it reads the controls from here, and
	// puts the functions React calls into it here.
	const controls = useRef({
		playing,
		speed,
		restart: () => {},
		changeTeam: (_team: string | null) => {},
	});
	controls.current.playing = playing;
	controls.current.speed = speed;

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
		let cleanupInput = () => {};

		(async () => {
			const [rules, unitTypes] = await Promise.all([
				loadRules(),
				loadUnitTypes(),
			]);
			const { scenario, map } = await loadScenario(SCENARIO, rules, unitTypes);
			await ready;
			if (cancelled) return;
			host.appendChild(app.canvas);

			// Everything lives in `world`, in tile units; moving or scaling it
			// is the camera. For now it just fits the whole map.
			const world = new Container();
			world.addChild(new MapView(map, rules).container);
			app.stage.addChild(world);

			let scale = 1;
			let unitsView: UnitsView | null = null;
			// You command the first team to start with; the AI runs the rest.
			let battle = createBattle([], scenario.teams[0].id);
			let rng = createRng(1);
			let lastStatus = "";

			const publish = () => {
				const teams = scenario.teams.map((team) => ({
					team,
					units: battle.units.filter((u) => u.team === team.id).length,
				}));
				const time = Math.floor(battle.time);
				// Only re-render React when something it shows has changed.
				const key = JSON.stringify([
					time,
					teams.map((t) => t.units),
					battle.result,
				]);
				if (key === lastStatus) return;
				lastStatus = key;
				setStatus({
					name: scenario.name,
					mapName: map.name,
					time,
					teams,
					result: battle.result,
				});
			};

			const describe = (units: Unit[]) => {
				const counts = new Map<string, number>();
				for (const u of units) {
					const name = unitTypes[u.type].name;
					counts.set(name, (counts.get(name) ?? 0) + 1);
				}
				setSelection([...counts].map(([name, n]) => `${n} ${name}`));
			};
			const input = new BattleControls({
				canvas: app.canvas,
				world,
				getBattle: () => battle,
				mapSize: {
					width: map.width * TILE_METERS,
					height: map.height * TILE_METERS,
				},
				onSelectionChange: describe,
			});
			app.stage.addChild(input.overlay);

			const startBattle = () => {
				unitsView?.destroy();
				const units = createUnits(scenario, unitTypes);
				unitsView = new UnitsView(units, scenario.teams, unitTypes);
				unitsView.setZoom(scale);
				world.addChild(unitsView.container);
				battle = createBattle(units, battle.playerTeam);
				rng = createRng(randomSeed());
				input.clearSelection();
				publish();
			};
			controls.current.restart = () => {
				startBattle();
				setPlaying(true);
			};
			controls.current.changeTeam = (team) => {
				// Every team starts the switch with a clean slate: the old
				// team goes back to the AI and the new one waits for orders.
				orderStop(battle.units);
				battle.playerTeam = team;
				input.clearSelection();
				setPlayerTeam(team);
			};
			setPlayerTeam(battle.playerTeam);

			const fitToScreen = () => {
				const { width, height } = app.screen;
				scale = Math.min(width / map.width, height / map.height);
				world.scale.set(scale);
				world.position.set(
					(width - map.width * scale) / 2,
					(height - map.height * scale) / 2,
				);
				unitsView?.setZoom(scale);
			};
			fitToScreen();
			app.renderer.on("resize", fitToScreen);
			startBattle();

			// Run as many fixed steps as the elapsed time and speed call for.
			let pending = 0;
			app.ticker.add((ticker) => {
				const { playing, speed } = controls.current;
				if (playing && !battle.result) {
					// Cap catch-up after a stall (like a background tab) at 1 s.
					pending = Math.min(pending + (ticker.deltaMS / 1000) * speed, speed);
					while (pending >= STEP_SECONDS && !battle.result) {
						stepBattle(battle, unitTypes, rng);
						pending -= STEP_SECONDS;
					}
				}
				// Orders can be given while paused, so draw every frame.
				unitsView?.update(battle.units);
				input.update();
				unitsView?.setSelected(input.selectedIds());
				publish();
			});
			cleanupInput = () => input.destroy();
		})().catch((e: unknown) => {
			if (!cancelled) setError(e instanceof Error ? e.message : String(e));
		});

		return () => {
			cancelled = true;
			cleanupInput();
			// Pixi can't be destroyed mid-init, so wait for init to settle first.
			ready.then(
				() => app.destroy(true, { children: true }),
				() => {},
			);
		};
	}, []);

	const winner = status?.result
		? status.teams.find((t) => t.team.id === status.result?.winner)?.team
		: undefined;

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
						{status?.name ?? "Battle"}
					</h1>
					{status && (
						<p className="mt-1 mb-0 text-sm text-(--sea-ink-soft)">
							On {status.mapName}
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

			<div className="mb-3 flex flex-wrap items-center gap-3">
				<Button
					size="sm"
					onClick={() => setPlaying((p) => !p)}
					disabled={!status || !!status.result}
				>
					{playing ? <Pause /> : <Play />}
					{playing ? "Pause" : "Play"}
				</Button>
				<Button
					size="sm"
					variant="outline"
					onClick={() => controls.current.restart()}
					disabled={!status}
				>
					<RotateCcw /> Restart
				</Button>
				<ToggleGroup
					type="single"
					variant="outline"
					size="sm"
					value={String(speed)}
					onValueChange={(v) => v && setSpeed(Number(v) as Speed)}
					aria-label="Battle speed"
				>
					{SPEEDS.map((s) => (
						<ToggleGroupItem
							key={s}
							value={String(s)}
							className="w-auto min-w-11 px-3 whitespace-nowrap"
						>
							{s}×
						</ToggleGroupItem>
					))}
				</ToggleGroup>
				{status && (
					<span className="text-sm font-semibold text-(--sea-ink-soft) tabular-nums">
						{clock(status.time)}
					</span>
				)}
			</div>

			{status && (
				<div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
					<span className="font-semibold text-(--sea-ink)">Play as</span>
					<ToggleGroup
						type="single"
						variant="outline"
						size="sm"
						value={playerTeam ?? WATCH}
						onValueChange={(v) =>
							v && controls.current.changeTeam(v === WATCH ? null : v)
						}
						aria-label="Team you command"
					>
						{status.teams.map(({ team }) => (
							<ToggleGroupItem
								key={team.id}
								value={team.id}
								className="w-auto gap-1.5 px-3 whitespace-nowrap"
							>
								<span
									className="inline-block h-2.5 w-3.5 rounded-[2px] border border-black/40"
									style={{ backgroundColor: team.color }}
								/>
								{team.name}
							</ToggleGroupItem>
						))}
						<ToggleGroupItem
							value={WATCH}
							className="w-auto px-3 whitespace-nowrap"
						>
							Watch only
						</ToggleGroupItem>
					</ToggleGroup>
					<span className="text-(--sea-ink-soft)">
						{!playerTeam
							? "The AI runs every team."
							: selection.length > 0
								? `Selected: ${selection.join(", ")}. Right-click to move or attack, S to stop, Esc to deselect.`
								: "Click or drag to select your units, then right-click to move or attack."}
					</span>
				</div>
			)}

			<div className="relative">
				<div
					ref={hostRef}
					className="h-[70vh] min-h-80 w-full overflow-hidden rounded-2xl border border-(--game-line)"
				/>
				{status?.result && (
					<div className="absolute inset-x-0 top-6 flex justify-center">
						<div className="flex items-center gap-3 rounded-xl border border-(--line) bg-(--surface-strong) px-4 py-2.5 shadow-lg">
							{winner && (
								<span
									className="inline-block h-3.5 w-5 rounded-[2px] border border-black/40"
									style={{ backgroundColor: winner.color }}
								/>
							)}
							<span className="font-bold text-(--sea-ink)">
								{winner ? `${winner.name} wins` : "No one is left"} after{" "}
								{clock(status.time)}
							</span>
							<Button size="sm" onClick={() => controls.current.restart()}>
								<RotateCcw /> Fight again
							</Button>
						</div>
					</div>
				)}
			</div>

			{status && (
				<ul className="mt-3 mb-0 flex list-none flex-wrap gap-x-5 gap-y-1 p-0 text-sm text-(--sea-ink-soft)">
					{status.teams.map(({ team, units }) => (
						<li
							key={team.id}
							className={`inline-flex items-center gap-1.5 ${units === 0 ? "line-through opacity-60" : ""}`}
						>
							<span
								className="inline-block h-2.5 w-3.5 rounded-[2px] border border-black/40"
								style={{ backgroundColor: team.color }}
							/>
							<span className="font-semibold text-(--sea-ink)">
								{team.name}
							</span>
							{units} {units === 1 ? "unit" : "units"} left
						</li>
					))}
				</ul>
			)}
		</main>
	);
}
