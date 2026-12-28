import {
	type PointerEvent as ReactPointerEvent,
	useCallback,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { BlockArt } from "#/components/asmr/BlockArt";
import { Slider } from "#/components/ui/slider";
import { PADS } from "#/lib/asmr/pads";
import { AsmrPlayer } from "#/lib/asmr/player";

const DEFAULT_VOLUME = 80;

const HARD_PRESS: Keyframe[] = [
	{ transform: "none" },
	{ transform: "translateY(9px)", offset: 0.25 },
	{ transform: "translateY(-2px)", offset: 0.7 },
	{ transform: "none" },
];

const SOFT_PRESS: Keyframe[] = [
	{ transform: "none" },
	{ transform: "scale(1.07, 0.78)", offset: 0.2 },
	{ transform: "scale(0.96, 1.07)", offset: 0.5 },
	{ transform: "scale(1.02, 0.97)", offset: 0.75 },
	{ transform: "none" },
];

const REDUCED_PRESS: Keyframe[] = [
	{ filter: "brightness(0.8)" },
	{ filter: "none" },
];

const reducedMotion = () =>
	matchMedia("(prefers-reduced-motion: reduce)").matches;

export function AsmrBoard() {
	const [volume, setVolume] = useState(DEFAULT_VOLUME);
	const volumeId = useId();

	const boardRef = useRef<HTMLDivElement>(null);
	const playerRef = useRef<AsmrPlayer | null>(null);
	/** The block each finger, or the mouse, is on. */
	const pointers = useRef(new Map<number, number>());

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

	const play = useCallback(
		(index: number) => {
			const board = boardRef.current;
			const block = board?.querySelector<HTMLElement>(`[data-pad="${index}"]`);
			if (!board || !block) return;
			// Blocks on the left sound in the left ear
			const middle = block.offsetLeft + block.offsetWidth / 2;
			const across = middle / board.offsetWidth;
			getPlayer().play(index, (across * 2 - 1) * 0.7);

			for (const animation of block.getAnimations()) animation.cancel();
			const soft = PADS[index].soft;
			if (reducedMotion()) block.animate(REDUCED_PRESS, 200);
			else block.animate(soft ? SOFT_PRESS : HARD_PRESS, soft ? 420 : 240);
		},
		[getPlayer],
	);

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
				return;
			}
			const index = PADS.findIndex(
				(pad) => pad.key === event.key.toUpperCase(),
			);
			if (index >= 0) play(index);
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [play]);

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
		if (index >= 0) play(index);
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
		play(index);
	};

	const onPointerEnd = (event: ReactPointerEvent) => {
		pointers.current.delete(event.pointerId);
		playerRef.current?.unlock();
	};

	return (
		<>
			<div className="mb-6 flex max-w-60 items-center gap-3 text-sm font-semibold">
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
							if (event.detail === 0) play(index);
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
			</div>
		</>
	);
}
