import { Play, Square } from "lucide-react";
import {
	type PointerEvent as ReactPointerEvent,
	useCallback,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { BlockArt } from "#/components/asmr/BlockArt";
import { Runner } from "#/components/asmr/Runner";
import { Button } from "#/components/ui/button";
import { Slider } from "#/components/ui/slider";
import { PADS } from "#/lib/asmr/pads";
import { AsmrPlayer } from "#/lib/asmr/player";

const DEFAULT_VOLUME = 80;
/** Steps a minute when the runner goes on their own. */
const DEFAULT_PACE = 150;

const HARD_STEP: Keyframe[] = [
	{ transform: "none" },
	{ transform: "translateY(9px)", offset: 0.25 },
	{ transform: "translateY(-2px)", offset: 0.7 },
	{ transform: "none" },
];

const SOFT_STEP: Keyframe[] = [
	{ transform: "none" },
	{ transform: "scale(1.07, 0.78)", offset: 0.2 },
	{ transform: "scale(0.96, 1.07)", offset: 0.5 },
	{ transform: "scale(1.02, 0.97)", offset: 0.75 },
	{ transform: "none" },
];

const REDUCED_STEP: Keyframe[] = [
	{ filter: "brightness(0.8)" },
	{ filter: "none" },
];

const reducedMotion = () =>
	matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Where the runner's feet go: a bit below the middle of the block's top. */
function footing(block: HTMLElement) {
	return {
		x: block.offsetLeft + block.offsetWidth / 2,
		y: block.offsetTop + block.offsetWidth * 0.7 * 0.72,
	};
}

const place = ({ x, y }: { x: number; y: number }) =>
	`translate(${x}px, ${y}px)`;

/** Any block one jump away, preferring not to turn straight back. */
function nextJump(blocks: HTMLElement[], from: number, before: number) {
	const here = blocks[from];
	const near = blocks.flatMap((block, i) => {
		const dx = Math.abs(block.offsetLeft - here.offsetLeft);
		const dy = Math.abs(block.offsetTop - here.offsetTop);
		const reachable =
			dx < here.offsetWidth * 1.5 && dy < here.offsetHeight * 1.5;
		return reachable && i !== from && i !== before ? [i] : [];
	});
	return near[Math.floor(Math.random() * near.length)];
}

export function AsmrBoard() {
	const [volume, setVolume] = useState(DEFAULT_VOLUME);
	const [pace, setPace] = useState(DEFAULT_PACE);
	const [running, setRunning] = useState(false);
	const volumeId = useId();
	const paceId = useId();

	const boardRef = useRef<HTMLDivElement>(null);
	const runnerRef = useRef<HTMLDivElement>(null);
	const playerRef = useRef<AsmrPlayer | null>(null);
	/** The block the runner is on, and the one before it. */
	const standing = useRef({ on: 0, before: -1 });
	/** The block each finger, or the mouse, is on. */
	const pointers = useRef(new Map<number, number>());

	const getBlocks = useCallback(
		() => [
			...(boardRef.current?.querySelectorAll<HTMLElement>("[data-pad]") ?? []),
		],
		[],
	);

	const getPlayer = useCallback(() => {
		playerRef.current ??= new AsmrPlayer(DEFAULT_VOLUME / 100);
		return playerRef.current;
	}, []);

	useEffect(
		() => () => {
			playerRef.current?.close();
			playerRef.current = null;
		},
		[],
	);

	const hop = useCallback(
		(index: number, duration: number) => {
			const runner = runnerRef.current;
			const block = getBlocks()[index];
			if (!runner || !block) return;
			const from = new DOMMatrix(getComputedStyle(runner).transform);
			const to = footing(block);
			for (const animation of runner.getAnimations()) animation.cancel();
			runner.style.transform = place(to);
			standing.current = { on: index, before: standing.current.on };
			if (reducedMotion()) return;
			const middle = {
				x: (from.e + to.x) / 2,
				y: Math.min(from.f, to.y) - block.offsetWidth * 0.35,
			};
			runner.animate(
				[
					{ transform: place({ x: from.e, y: from.f }), easing: "ease-out" },
					{ transform: place(middle), easing: "ease-in" },
					{ transform: place(to) },
				],
				duration,
			);
		},
		[getBlocks],
	);

	const sound = useCallback(
		(index: number) => {
			const board = boardRef.current;
			const block = getBlocks()[index];
			if (!board || !block) return;
			// Blocks on the left sound in the left ear
			const across = footing(block).x / board.offsetWidth;
			getPlayer().play(index, (across * 2 - 1) * 0.7);

			for (const animation of block.getAnimations()) animation.cancel();
			const soft = PADS[index].soft;
			if (reducedMotion()) block.animate(REDUCED_STEP, 200);
			else block.animate(soft ? SOFT_STEP : HARD_STEP, soft ? 420 : 240);
		},
		[getBlocks, getPlayer],
	);

	const step = useCallback(
		(index: number) => {
			sound(index);
			hop(index, 160);
		},
		[sound, hop],
	);

	// Keeps the runner on their block as the board changes size
	useEffect(() => {
		const board = boardRef.current;
		if (!board) return;
		const observer = new ResizeObserver(() => {
			const runner = runnerRef.current;
			const block = getBlocks()[standing.current.on];
			if (!runner || !block) return;
			runner.style.transform = place(footing(block));
			runner.style.visibility = "visible";
		});
		observer.observe(board);
		return () => observer.disconnect();
	}, [getBlocks]);

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
				return;
			}
			const index = PADS.findIndex(
				(pad) => pad.key === event.key.toUpperCase(),
			);
			if (index >= 0) step(index);
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [step]);

	useEffect(() => {
		if (!running) return;
		const interval = 60_000 / pace;
		const flight = Math.min(260, interval * 0.65);
		let landing: ReturnType<typeof setTimeout>;
		const jump = () => {
			const { on, before } = standing.current;
			const next = nextJump(getBlocks(), on, before);
			hop(next, flight);
			landing = setTimeout(() => sound(next), flight);
		};
		jump();
		const timer = setInterval(jump, interval);
		return () => {
			clearInterval(timer);
			clearTimeout(landing);
		};
	}, [running, pace, getBlocks, hop, sound]);

	const padUnder = (event: ReactPointerEvent) => {
		const block = document
			.elementFromPoint(event.clientX, event.clientY)
			?.closest<HTMLElement>("[data-pad]");
		return block ? Number(block.dataset.pad) : -1;
	};

	const onPointerDown = (event: ReactPointerEvent) => {
		if (event.button !== 0) return;
		const index = padUnder(event);
		pointers.current.set(event.pointerId, index);
		if (index >= 0) step(index);
	};

	const onPointerMove = (event: ReactPointerEvent) => {
		const last = pointers.current.get(event.pointerId);
		if (last === undefined) return;
		// The mouse was let go of somewhere off the board
		if (event.buttons === 0) {
			pointers.current.delete(event.pointerId);
			return;
		}
		const index = padUnder(event);
		// The gaps between blocks don't count as leaving one
		if (index < 0 || index === last) return;
		pointers.current.set(event.pointerId, index);
		step(index);
	};

	const onPointerEnd = (event: ReactPointerEvent) => {
		pointers.current.delete(event.pointerId);
		playerRef.current?.unlock();
	};

	return (
		<>
			<div className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-4">
				<Button
					className="w-32 bg-(--tile-solid-bg) text-(--tile-solid-ink) hover:bg-(--tile-solid-hover)"
					onClick={() => {
						// Opens the audio while there's a click to allow it
						if (!running) sound(standing.current.on);
						setRunning(!running);
					}}
				>
					{running ? <Square /> : <Play />}
					{running ? "Stop running" : "Auto run"}
				</Button>
				<div className="flex min-w-40 flex-1 items-center gap-3 text-sm font-semibold sm:max-w-52">
					<span id={paceId} className="shrink-0">
						Speed
					</span>
					<Slider
						aria-labelledby={paceId}
						min={60}
						max={360}
						step={10}
						value={[pace]}
						onValueChange={([next]) => setPace(next)}
					/>
				</div>
				<div className="flex min-w-40 flex-1 items-center gap-3 text-sm font-semibold sm:max-w-52">
					<span id={volumeId} className="shrink-0">
						Volume
					</span>
					<Slider
						aria-labelledby={volumeId}
						min={0}
						max={100}
						value={[volume]}
						onValueChange={([next]) => {
							setVolume(next);
							getPlayer().setVolume(next / 100);
						}}
					/>
				</div>
			</div>

			<div
				ref={boardRef}
				className="asmr-board"
				onPointerDown={onPointerDown}
				onPointerMove={onPointerMove}
				onPointerUp={onPointerEnd}
				onPointerCancel={onPointerEnd}
			>
				{PADS.map((pad, index) => (
					<button
						key={pad.id}
						type="button"
						data-pad={index}
						aria-keyshortcuts={pad.key}
						className="asmr-block"
						// Pointers are handled by the board. This is Enter and Space.
						onClick={(event) => {
							if (event.detail === 0) step(index);
						}}
					>
						<span className="asmr-top" style={{ backgroundColor: pad.top }}>
							<BlockArt id={pad.id} />
						</span>
						<span className="asmr-front" style={{ backgroundColor: pad.front }}>
							{pad.label}
							<span aria-hidden="true" className="asmr-key">
								{pad.key}
							</span>
						</span>
					</button>
				))}
				<div ref={runnerRef} className="asmr-runner">
					<Runner />
				</div>
			</div>
		</>
	);
}
