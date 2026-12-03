import { type Container, Graphics } from "pixi.js";
import { orderAttack, orderMove, orderStop } from "#/lib/battle/commands";
import { TILE_METERS } from "#/lib/battle/map";
import type { Unit } from "#/lib/battle/scenario";
import { type Battle, plannedRoute } from "#/lib/battle/simulation";

/**
 * RTS-style control of the player's team, on top of the battle canvas:
 *
 * - Left-click one of your units to select it; Shift-click adds or removes.
 * - Drag a box to select all of your units inside it.
 * - Right-click the ground to move there, or an enemy to attack it.
 * - S stops the selected units; Esc clears the selection.
 *
 * Selection lives here, not in the battle. The orders it gives are set on
 * the units, and the simulation carries them out.
 */

type Point = { x: number; y: number };

export interface BattleControlsOptions {
	canvas: HTMLCanvasElement;
	/** The map's container: its position and scale turn tiles into pixels. */
	world: Container;
	getBattle: () => Battle;
	/** Map size in meters, to keep move orders on the map. */
	mapSize: { width: number; height: number };
	/** Called with the selected units whenever the selection changes. */
	onSelectionChange: (units: Unit[]) => void;
	/** The UI scale (ADR 0013); every pixel size here is multiplied by it. */
	getUiScale: () => number;
}

/**
 * Half the size of a unit's box on screen at UI scale 1, plus a little slack
 * for clicks (more below, where the health and morale bars are).
 */
const HIT = { x: 15 + 3, y: 10 + 8 } as const;
/** How far, in pixels, the pointer moves before a press becomes a drag. */
const DRAG_THRESHOLD = 5;
/** How long the ring shown where an order was given lasts, in ms. */
const PING_MS = 500;

const MOVE_COLOR = 0xffffff;
const ATTACK_COLOR = 0xe0402f;

export class BattleControls {
	/** Screen-space drawings: order lines, the drag box and order pings. */
	readonly overlay = new Graphics();
	private readonly selected = new Set<string>();
	private dragStart: (Point & { additive: boolean }) | null = null;
	private dragNow: Point | null = null;
	private ping: (Point & { color: number; at: number }) | null = null;
	private readonly cleanup: (() => void)[] = [];

	constructor(private readonly options: BattleControlsOptions) {
		const { canvas } = options;
		const on = <K extends keyof HTMLElementEventMap>(
			target: HTMLElement | Window,
			type: K,
			handler: (e: HTMLElementEventMap[K]) => void,
		) => {
			target.addEventListener(type, handler as EventListener);
			this.cleanup.push(() =>
				target.removeEventListener(type, handler as EventListener),
			);
		};
		on(canvas, "pointerdown", (e) => this.pointerDown(e));
		on(canvas, "pointermove", (e) => this.pointerMove(e));
		on(canvas, "pointerup", (e) => this.pointerUp(e));
		on(canvas, "contextmenu", (e) => e.preventDefault());
		on(window, "keydown", (e) => this.keyDown(e));
	}

	/** The team the player commands, or null when the AI runs every team. */
	get playerTeam() {
		return this.options.getBattle().playerTeam;
	}

	clearSelection() {
		this.selected.clear();
		this.selectionChanged();
	}

	selectedIds(): ReadonlySet<string> {
		return this.selected;
	}

	/** Drops fallen units from the selection and redraws the overlay. */
	update() {
		const units = this.options.getBattle().units;
		const standing = new Set(units.map((u) => u.id));
		let dropped = false;
		for (const id of this.selected) {
			if (!standing.has(id)) {
				this.selected.delete(id);
				dropped = true;
			}
		}
		if (dropped) this.selectionChanged();
		this.draw(units);
	}

	destroy() {
		for (const undo of this.cleanup) undo();
		this.overlay.destroy();
	}

	// ---- Input --------------------------------------------------------------

	private local(e: PointerEvent): Point {
		const rect = this.options.canvas.getBoundingClientRect();
		return { x: e.clientX - rect.left, y: e.clientY - rect.top };
	}

	private pointerDown(e: PointerEvent) {
		if (!this.playerTeam) return;
		if (e.button === 2) {
			this.giveOrder(this.local(e));
			return;
		}
		if (e.button !== 0) return;
		this.options.canvas.setPointerCapture(e.pointerId);
		this.dragStart = { ...this.local(e), additive: e.shiftKey };
		this.dragNow = null;
	}

	private pointerMove(e: PointerEvent) {
		if (!this.dragStart) return;
		const p = this.local(e);
		const moved = Math.hypot(p.x - this.dragStart.x, p.y - this.dragStart.y);
		if (this.dragNow || moved > DRAG_THRESHOLD) this.dragNow = p;
	}

	private pointerUp(e: PointerEvent) {
		const start = this.dragStart;
		if (!start || e.button !== 0) return;
		this.dragStart = null;
		const end = this.dragNow;
		this.dragNow = null;
		const mine = this.myUnits();

		if (end) {
			// Box select: everything of ours whose center is inside.
			const left = Math.min(start.x, end.x);
			const right = Math.max(start.x, end.x);
			const top = Math.min(start.y, end.y);
			const bottom = Math.max(start.y, end.y);
			if (!start.additive) this.selected.clear();
			for (const unit of mine) {
				const s = this.toScreen(unit);
				if (s.x >= left && s.x <= right && s.y >= top && s.y <= bottom) {
					this.selected.add(unit.id);
				}
			}
		} else {
			const unit = this.unitAt(start, mine);
			if (!start.additive) this.selected.clear();
			if (unit) {
				if (start.additive && this.selected.has(unit.id)) {
					this.selected.delete(unit.id);
				} else {
					this.selected.add(unit.id);
				}
			}
		}
		this.selectionChanged();
	}

	private keyDown(e: KeyboardEvent) {
		const target = e.target;
		if (
			target instanceof HTMLInputElement ||
			target instanceof HTMLTextAreaElement ||
			(target instanceof HTMLElement && target.isContentEditable)
		) {
			return;
		}
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		if (e.key === "Escape") this.clearSelection();
		if (e.key.toLowerCase() === "s") orderStop(this.selectedUnits());
	}

	private giveOrder(at: Point) {
		const units = this.selectedUnits();
		if (units.length === 0) return;
		const enemies = this.options
			.getBattle()
			.units.filter((u) => u.team !== this.playerTeam);
		const target = this.unitAt(at, enemies);
		if (target) {
			orderAttack(units, target);
			this.ping = {
				...this.toScreen(target),
				color: ATTACK_COLOR,
				at: performance.now(),
			};
		} else {
			orderMove(units, this.toMeters(at), this.options.mapSize);
			this.ping = { ...at, color: MOVE_COLOR, at: performance.now() };
		}
	}

	// ---- Helpers ------------------------------------------------------------

	private myUnits() {
		return this.options
			.getBattle()
			.units.filter((u) => u.team === this.playerTeam);
	}

	private selectedUnits() {
		return this.options
			.getBattle()
			.units.filter((u) => this.selected.has(u.id));
	}

	private selectionChanged() {
		this.options.onSelectionChange(this.selectedUnits());
	}

	private toScreen(p: Point): Point {
		const { world } = this.options;
		return {
			x: world.x + (p.x / TILE_METERS) * world.scale.x,
			y: world.y + (p.y / TILE_METERS) * world.scale.y,
		};
	}

	private toMeters(p: Point): Point {
		const { world } = this.options;
		return {
			x: ((p.x - world.x) / world.scale.x) * TILE_METERS,
			y: ((p.y - world.y) / world.scale.y) * TILE_METERS,
		};
	}

	/** The unit under a screen point, preferring the one drawn on top. */
	private unitAt(p: Point, candidates: Unit[]): Unit | null {
		for (let i = candidates.length - 1; i >= 0; i--) {
			const s = this.toScreen(candidates[i]);
			const k = this.options.getUiScale();
			if (
				Math.abs(p.x - s.x) <= HIT.x * k &&
				Math.abs(p.y - s.y) <= HIT.y * k
			) {
				return candidates[i];
			}
		}
		return null;
	}

	// ---- Drawing ------------------------------------------------------------

	private draw(units: Unit[]) {
		const g = this.overlay.clear();
		const k = this.options.getUiScale();
		const byId = new Map(units.map((u) => [u.id, u]));

		// What each selected unit has been told to do.
		for (const id of this.selected) {
			const unit = byId.get(id);
			if (!unit?.order) continue;
			const from = this.toScreen(unit);
			if (unit.order.kind === "move") {
				const to = this.toScreen(unit.order);
				// Follow the route around obstacles, if it has one.
				let a = from;
				for (const waypoint of plannedRoute(unit) ?? []) {
					const b = this.toScreen(waypoint);
					dashedLine(g, a, b, 6 * k, 4 * k);
					a = b;
				}
				dashedLine(g, a, to, 6 * k, 4 * k);
				g.stroke({ color: MOVE_COLOR, width: 1.5 * k, alpha: 0.9 });
				g.circle(to.x, to.y, 3 * k).fill({ color: MOVE_COLOR, alpha: 0.9 });
			} else {
				const target = byId.get(unit.order.target);
				if (!target) continue;
				const to = this.toScreen(target);
				g.moveTo(from.x, from.y).lineTo(to.x, to.y);
				g.stroke({ color: ATTACK_COLOR, width: 1.5 * k, alpha: 0.9 });
			}
		}

		if (this.dragStart && this.dragNow) {
			const { x, y } = this.dragStart;
			g.rect(x, y, this.dragNow.x - x, this.dragNow.y - y)
				.fill({ color: 0xffffff, alpha: 0.12 })
				.stroke({ color: 0xffffff, width: k, alpha: 0.9 });
		}

		if (this.ping) {
			const t = (performance.now() - this.ping.at) / PING_MS;
			if (t >= 1) {
				this.ping = null;
			} else {
				g.circle(this.ping.x, this.ping.y, (6 + 14 * t) * k).stroke({
					color: this.ping.color,
					width: 2 * k,
					alpha: 1 - t,
				});
			}
		}
	}
}

function dashedLine(
	g: Graphics,
	a: Point,
	b: Point,
	dash: number,
	gap: number,
) {
	const length = Math.hypot(b.x - a.x, b.y - a.y);
	if (length === 0) return;
	const ux = (b.x - a.x) / length;
	const uy = (b.y - a.y) / length;
	for (let d = 0; d < length; d += dash + gap) {
		const end = Math.min(d + dash, length);
		g.moveTo(a.x + ux * d, a.y + uy * d).lineTo(a.x + ux * end, a.y + uy * end);
	}
}
