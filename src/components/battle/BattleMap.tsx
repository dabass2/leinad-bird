import { Link } from "@tanstack/react-router";
import {
	ArrowLeft,
	Maximize,
	Maximize2,
	Minimize2,
	Pause,
	Pencil,
	Play,
	RotateCcw,
} from "lucide-react";
import { Application, Container } from "pixi.js";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "#/components/ui/button";
import { Separator } from "#/components/ui/separator";
import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group";
import { orderStop } from "#/lib/battle/commands";
import { loadRules, TILE_METERS } from "#/lib/battle/map";
import { MapView, UnitsView } from "#/lib/battle/render";
import {
	createUnits,
	loadScenario,
	retreatZones,
	type Team,
	type Unit,
} from "#/lib/battle/scenario";
import { loadSettings, tickSeconds } from "#/lib/battle/settings";
import { type Battle, createBattle, stepBattle } from "#/lib/battle/simulation";
import { buildTerrain, isPassable } from "#/lib/battle/terrain";
import {
	loadUiScaleSetting,
	resolveUiScale,
	saveUiScaleSetting,
	UI_SCALE_STEPS,
	type UiScaleSetting,
} from "#/lib/battle/ui-scale";
import { loadUnitTypes } from "#/lib/battle/units";
import { createRng, randomSeed } from "#/lib/games/engine";
import { BattleCamera } from "./BattleCamera";
import { BattleControls } from "./BattleControls";

const SCENARIO = "test-battle";
/** How many times faster than real time the battle can run. */
const SPEEDS = [1, 5, 20] as const;
type Speed = (typeof SPEEDS)[number];
/** The team picker's value for letting the AI run every team. */
const WATCH = "watch";

type Status = {
	name: string;
	mapName: string;
	/** Seconds of battle so far, rounded down. */
	time: number;
	/** Per team: units still fighting, and units that have broken. */
	teams: { team: Team; units: number; broken: number }[];
	result: Battle["result"];
};

const clock = (seconds: number) =>
	`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

const SWATCH = "inline-block h-2.5 w-3.5 rounded-[2px] border border-black/40";

/** The battle, filling the whole window, with its controls over the map. */
export function BattleMap() {
	const hostRef = useRef<HTMLDivElement>(null);
	const [status, setStatus] = useState<Status | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [playing, setPlaying] = useState(true);
	const [speed, setSpeed] = useState<Speed>(5);
	const [playerTeam, setPlayerTeam] = useState<string | null>(null);
	/** What's selected, as counts per unit type name ("2 Spearman"). */
	const [selection, setSelection] = useState<string[]>([]);
	const [fullscreen, setFullscreen] = useState(false);

	// UI scale (ADR 0013): the player's setting, resolved for this window.
	const [uiScaleSetting, setUiScaleSetting] =
		useState<UiScaleSetting>(loadUiScaleSetting);
	const [windowSize, setWindowSize] = useState(() => ({
		width: window.innerWidth,
		height: window.innerHeight,
	}));
	useEffect(() => {
		const onResize = () =>
			setWindowSize({ width: window.innerWidth, height: window.innerHeight });
		window.addEventListener("resize", onResize);
		return () => window.removeEventListener("resize", onResize);
	}, []);
	const uiScale = resolveUiScale(
		uiScaleSetting,
		windowSize.width,
		windowSize.height,
	);
	const changeUiScale = (setting: UiScaleSetting) => {
		setUiScaleSetting(setting);
		saveUiScaleSetting(setting);
	};
	// The HUD is sized in rem, so scaling the root font size scales all of
	// it. Put back when leaving the battle, before the next page paints.
	useLayoutEffect(() => {
		const root = document.documentElement;
		const before = root.style.fontSize;
		root.style.fontSize = `${uiScale * 100}%`;
		return () => {
			root.style.fontSize = before;
		};
	}, [uiScale]);

	// Track the browser's full-screen mode, which Esc can also leave.
	useEffect(() => {
		const sync = () => setFullscreen(document.fullscreenElement !== null);
		document.addEventListener("fullscreenchange", sync);
		return () => document.removeEventListener("fullscreenchange", sync);
	}, []);
	const toggleFullscreen = () => {
		if (document.fullscreenElement) void document.exitFullscreen();
		else void document.documentElement.requestFullscreen().catch(() => {});
	};

	// The game loop runs outside React; it reads the controls from here, and
	// puts the functions React calls into it here.
	const controls = useRef({
		playing,
		speed,
		uiScale,
		restart: () => {},
		changeTeam: (_team: string | null) => {},
		fitMap: () => {},
	});
	controls.current.playing = playing;
	controls.current.speed = speed;
	controls.current.uiScale = uiScale;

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
		let cleanup = () => {};

		(async () => {
			const [rules, unitTypes, settings] = await Promise.all([
				loadRules(),
				loadUnitTypes(),
				loadSettings(),
			]);
			const { scenario, map } = await loadScenario(SCENARIO, rules, unitTypes);
			const terrain = buildTerrain(map, rules, unitTypes);
			await ready;
			if (cancelled) return;
			host.appendChild(app.canvas);

			// Everything lives in `world`, in tile units; the camera moves and
			// scales it.
			const world = new Container();
			// Each team's spawn zone is shown in its color; unused zones aren't.
			const spawnColors = new Map(
				scenario.teams.map((t) => [t.spawn, t.color] as const),
			);
			world.addChild(new MapView(map, rules, spawnColors).container);
			const zones = retreatZones(scenario, map);
			// Ground any unit can stand on, for placing units in their zones.
			const open = terrain.fieldFor("");
			const canStand = (p: { x: number; y: number }) => isPassable(open, p);
			app.stage.addChild(world);

			const camera = new BattleCamera({
				canvas: app.canvas,
				world,
				mapSize: { width: map.width, height: map.height },
				screen: () => app.screen,
				getUiScale: () => controls.current.uiScale,
			});
			app.renderer.on("resize", () => camera.resized());
			controls.current.fitMap = () => camera.fitMap();

			let unitsView: UnitsView | null = null;
			// You command the first team to start with; the AI runs the rest.
			let battle = createBattle([], {
				playerTeam: scenario.teams[0].id,
				terrain,
				settings,
			});
			let rng = createRng(1);
			let lastStatus = "";

			const publish = () => {
				const teams = scenario.teams.map((team) => {
					const mine = battle.units.filter((u) => u.team === team.id);
					const broken = mine.filter((u) => u.broken).length;
					return { team, units: mine.length - broken, broken };
				});
				const time = Math.floor(battle.time);
				// Only re-render React when something it shows has changed.
				const key = JSON.stringify([
					time,
					teams.map((t) => [t.units, t.broken]),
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
				getUiScale: () => controls.current.uiScale,
			});
			app.stage.addChild(input.overlay);

			const startBattle = () => {
				unitsView?.destroy();
				const units = createUnits(scenario, unitTypes, map, canStand);
				unitsView = new UnitsView(units, scenario.teams, unitTypes);
				world.addChild(unitsView.container);
				battle = createBattle(units, {
					playerTeam: battle.playerTeam,
					terrain,
					settings,
					retreatZones: zones,
				});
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
			startBattle();

			// Run as many fixed ticks as the elapsed time and speed call for.
			const tick = tickSeconds(settings);
			let pending = 0;
			app.ticker.add((ticker) => {
				const { playing, speed } = controls.current;
				if (playing && !battle.result) {
					// Cap catch-up after a stall (like a background tab) at 1 s.
					pending = Math.min(pending + (ticker.deltaMS / 1000) * speed, speed);
					while (pending >= tick && !battle.result) {
						stepBattle(battle, unitTypes, rng);
						pending -= tick;
					}
				}
				// The camera and orders can change while paused, so draw every frame.
				camera.tick(ticker.deltaMS);
				unitsView?.setZoom(camera.scale, controls.current.uiScale);
				unitsView?.update(battle.units);
				input.update();
				unitsView?.setSelected(input.selectedIds());
				publish();
			});
			cleanup = () => {
				input.destroy();
				camera.destroy();
			};
		})().catch((e: unknown) => {
			if (!cancelled) setError(e instanceof Error ? e.message : String(e));
		});

		return () => {
			cancelled = true;
			cleanup();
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
		<div className="fixed inset-0 overflow-hidden bg-(--bg-base)">
			<div ref={hostRef} className="absolute inset-0" />

			<div className="absolute inset-x-2 top-2 z-10 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-(--line) bg-(--surface-strong) px-3 py-2 text-sm shadow-sm backdrop-blur">
				<Button asChild size="sm" variant="ghost" className="text-(--sea-ink)!">
					<Link to="/games">
						<ArrowLeft /> Games
					</Link>
				</Button>
				<div className="mr-1 leading-tight">
					<div className="font-extrabold text-(--sea-ink)">
						{status?.name ?? "Battle"}
					</div>
					{status && (
						<div className="text-xs text-(--sea-ink-soft)">
							On {status.mapName}
						</div>
					)}
				</div>

				<Separator orientation="vertical" className="h-6!" />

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
					<span className="font-semibold text-(--sea-ink-soft) tabular-nums">
						{clock(status.time)}
					</span>
				)}

				<Separator orientation="vertical" className="h-6!" />

				{status && (
					<div className="flex items-center gap-2">
						<span className="font-semibold whitespace-nowrap text-(--sea-ink)">
							Play as
						</span>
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
										className={SWATCH}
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
					</div>
				)}

				<div className="ml-auto flex items-center gap-2">
					<label className="flex items-center gap-1.5 whitespace-nowrap text-(--sea-ink)">
						<span className="font-semibold">UI scale</span>
						<select
							value={String(uiScaleSetting)}
							onChange={(e) =>
								changeUiScale(
									e.target.value === "auto" ? "auto" : Number(e.target.value),
								)
							}
							className="h-8 rounded-md border border-(--line) bg-(--surface-strong) px-1.5 text-(--sea-ink)"
						>
							<option value="auto">
								Auto (
								{resolveUiScale("auto", windowSize.width, windowSize.height)}
								×)
							</option>
							{UI_SCALE_STEPS.map((step) => (
								<option key={step} value={String(step)}>
									{step}×
								</option>
							))}
						</select>
					</label>
					<Button
						asChild
						size="sm"
						variant="outline"
						className="text-(--sea-ink)!"
					>
						<Link to="/games/battle-editor">
							<Pencil /> Map editor
						</Link>
					</Button>
					<Button
						size="sm"
						variant="outline"
						onClick={toggleFullscreen}
						aria-label={fullscreen ? "Exit full screen" : "Full screen"}
						title={fullscreen ? "Exit full screen" : "Full screen"}
					>
						{fullscreen ? <Minimize2 /> : <Maximize2 />}
					</Button>
				</div>
			</div>

			{error && (
				<p className="absolute inset-x-2 top-20 z-10 m-0 rounded-lg border border-(--danger-line) bg-(--danger-soft) px-4 py-2 text-sm whitespace-pre-wrap text-(--sea-ink)">
					{error}
				</p>
			)}

			<div className="pointer-events-none absolute inset-0">
				{status?.result && (
					<div className="pointer-events-none absolute inset-x-0 top-20 flex justify-center">
						<div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-(--line) bg-(--surface-strong) px-4 py-2.5 shadow-lg">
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

				{status && (
					<div className="pointer-events-none absolute bottom-3 left-3 flex max-w-[calc(100%-8rem)] flex-col gap-1.5">
						<ul className="m-0 flex w-fit list-none flex-wrap gap-x-4 gap-y-1 rounded-lg bg-(--surface-strong) px-3 py-1.5 text-xs text-(--sea-ink-soft) shadow-sm">
							{status.teams.map(({ team, units, broken }) => (
								<li
									key={team.id}
									className={`inline-flex items-center gap-1.5 ${units === 0 ? "line-through opacity-60" : ""}`}
								>
									<span
										className={SWATCH}
										style={{ backgroundColor: team.color }}
									/>
									<span className="font-semibold text-(--sea-ink)">
										{team.name}
									</span>
									{units} fighting{broken > 0 ? `, ${broken} broken` : ""}
								</li>
							))}
						</ul>
						<p className="m-0 w-fit rounded-lg bg-(--surface-strong) px-3 py-1.5 text-xs text-(--sea-ink-soft) shadow-sm">
							{!playerTeam
								? "The AI runs every team."
								: selection.length > 0
									? `Selected: ${selection.join(", ")}. Right-click to move or attack, S to stop, Esc to deselect.`
									: "Click or drag to select your units, then right-click to move or attack."}{" "}
							Scroll to zoom; middle-drag, Space-drag or arrow keys to pan.
						</p>
					</div>
				)}

				<Button
					size="sm"
					variant="outline"
					className="pointer-events-auto absolute right-3 bottom-3 bg-(--surface-strong)"
					onClick={() => controls.current.fitMap()}
				>
					<Maximize /> Fit map
				</Button>
			</div>
		</div>
	);
}
