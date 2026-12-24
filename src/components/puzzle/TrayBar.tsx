import { Inbox, Pencil } from "lucide-react";
import type { Ref } from "react";
import { MAX_TRAYS, TRAY_COLORS } from "#/lib/puzzle/trays";
import { cn } from "#/lib/utils";
import type { TTrayInfo } from "./TrayLabels";

const BUTTON =
	"pointer-events-auto cursor-pointer rounded-full bg-(--art-well)/90 text-(--sea-ink) shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)";

export function AddTrayButton({
	count,
	onAdd,
}: {
	count: number;
	onAdd: () => void;
}) {
	const isFull = count >= MAX_TRAYS;
	const description = isFull
		? `${MAX_TRAYS} trays is the most that fit`
		: "Add a tray to sort pieces into";
	return (
		<button
			type="button"
			disabled={isFull}
			onClick={onAdd}
			aria-label={`Add tray: ${description}`}
			title={description}
			className={cn(
				BUTTON,
				"flex h-13 min-w-13 items-center justify-center gap-2.5 text-sm font-semibold disabled:cursor-default disabled:opacity-50 md:pr-5 md:pl-4",
			)}
		>
			<Inbox className="size-5" aria-hidden />
			<span className="hidden md:inline">Add tray</span>
		</button>
	);
}

interface TrayBarProps {
	ref: Ref<HTMLDivElement>;
	trays: TTrayInfo[];
	/** The one filling the screen */
	shownId: number | null;
	/** The one a held piece is over */
	hoveredId: number | null;
	onToggle: (id: number) => void;
	onEdit: (id: number) => void;
}

/**
 * A button per tray, always in reach however far the table is zoomed in. Tap
 * one to look in the tray, or drop a piece on it to put it in.
 */
export function TrayBar({
	ref,
	trays,
	shownId,
	hoveredId,
	onToggle,
	onEdit,
}: TrayBarProps) {
	return (
		<div
			ref={ref}
			role="toolbar"
			aria-label="Trays"
			className="order-last flex w-full flex-wrap gap-2 lg:order-none lg:w-auto lg:flex-1"
		>
			{trays.map(({ id, name, color, count }) => {
				const isShown = id === shownId;
				return (
					<div
						key={id}
						data-tray-button={id}
						className={cn(
							"pointer-events-auto flex rounded-full motion-safe:transition-transform",
							id === hoveredId && "scale-110 ring-4 ring-(--primary)",
						)}
					>
						<button
							type="button"
							aria-pressed={isShown}
							aria-label={`${name}, ${count} pieces`}
							title={isShown ? "Back to where you were" : "Look in this tray"}
							onClick={() => onToggle(id)}
							className={cn(
								BUTTON,
								"flex h-11 items-center gap-2 px-3.5 text-sm font-semibold md:h-13 md:px-4",
								isShown &&
									"rounded-r-none bg-(--primary) text-(--primary-foreground)",
							)}
						>
							<span
								aria-hidden
								style={{ background: TRAY_COLORS[color].hex }}
								className="size-3 shrink-0 rounded-full ring-1 ring-black/30"
							/>
							<span className="max-w-20 truncate md:max-w-32">{name}</span>
							<span className="tabular-nums opacity-75">
								{count.toLocaleString()}
							</span>
						</button>
						{isShown && (
							<button
								type="button"
								aria-label={`Edit ${name}`}
								title="Rename, recolour or remove"
								onClick={() => onEdit(id)}
								className={cn(
									BUTTON,
									"grid h-11 w-12 place-items-center rounded-l-none md:h-13",
								)}
							>
								<Pencil className="size-4" aria-hidden />
							</button>
						)}
					</div>
				);
			})}
		</div>
	);
}
