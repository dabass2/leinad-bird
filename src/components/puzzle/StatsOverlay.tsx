import { type RefObject, useEffect, useState } from "react";
import type { PuzzleScene } from "#/lib/puzzle/scene";
import type { TSceneStats } from "#/lib/puzzle/stats";

const REFRESH_MS = 250;

const formatMs = (ms: number | null) =>
	ms === null ? "–" : `${ms.toFixed(2)} ms`;

const rowsFor = (stats: TSceneStats): [string, string][] => [
	["FPS", stats.fps === null ? "idle" : stats.fps.toFixed(0)],
	["CPU", formatMs(stats.cpuMs)],
	["GPU", formatMs(stats.gpuMs)],
	["Draw calls", stats.drawCalls.toLocaleString()],
	["Fills", stats.fills.toLocaleString()],
	["Triangles", stats.triangles.toLocaleString()],
	[
		"Pieces",
		`${stats.pieces.toLocaleString()} / ${stats.totalPieces.toLocaleString()}`,
	],
	["Outline", `${stats.outlinePoints} points`],
	["Canvas", `${stats.canvas.width} × ${stats.canvas.height}`],
	["Textures", `~${(stats.textureBytes / 2 ** 20).toFixed(1)} MB`],
];

/** How hard the board is to draw. Measuring only happens while it's shown. */
export function StatsOverlay({
	sceneRef,
}: {
	sceneRef: RefObject<PuzzleScene | null>;
}) {
	const [stats, setStats] = useState<TSceneStats | null>(null);

	useEffect(() => {
		const scene = sceneRef.current;
		if (!scene) return;
		scene.setMeasuring(true);
		const timer = setInterval(() => setStats(scene.readStats()), REFRESH_MS);
		return () => {
			clearInterval(timer);
			scene.setMeasuring(false);
		};
	}, [sceneRef]);

	if (!stats) return null;
	return (
		<div className="pointer-events-none w-52 self-start rounded-lg bg-black/75 px-3 py-2 font-mono text-xs text-white">
			<dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
				{rowsFor(stats).map(([name, value]) => (
					<div key={name} className="contents">
						<dt className="text-white/70">{name}</dt>
						<dd className="m-0 text-right tabular-nums">{value}</dd>
					</div>
				))}
			</dl>
			<p className="m-0 mt-1.5 line-clamp-2 text-[0.625rem] text-white/70">
				{stats.gpu}
			</p>
		</div>
	);
}
