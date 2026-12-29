import type { ReactElement, ReactNode } from "react";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "#/components/ui/alert-dialog";
import {
	formatDimensions,
	goodUpToPieces,
	isEnoughForPaint,
	PAINT_SIDE,
} from "#/lib/library/sizes";
import { cn } from "#/lib/utils";
import type { TLibraryApp, TPicture } from "#/types/library";

export const APP_NAMES: Record<TLibraryApp, string> = {
	puzzle: "Puzzles",
	paint: "Paint by numbers",
};

export const PANEL =
	"rounded-2xl border border-(--line) bg-(--surface) text-(--sea-ink)";
export const GRID =
	"grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 [&>*]:min-w-0";
export const SELECT =
	"h-9 max-w-full rounded-md border border-(--lagoon-deep) bg-background px-2 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm";

export function ErrorText({ error }: { error: Error | null }) {
	if (!error) return null;
	return (
		<p role="alert" className="my-2 text-sm font-medium text-destructive">
			{error.message}
		</p>
	);
}

/** A picture's pixels, and what they're enough for. */
export function Dimensions({
	size,
	app = "puzzle",
	className,
}: {
	size: { width: number; height: number };
	app?: TLibraryApp;
	className?: string;
}) {
	const pieces = goodUpToPieces(size);
	const isPaint = app === "paint";
	const isTooSmall = isPaint ? !isEnoughForPaint(size) : pieces === null;
	let note = `Good up to ${pieces?.toLocaleString("en-US")} pieces`;
	if (isPaint) note = "Large enough to paint";
	if (isTooSmall) {
		note = isPaint
			? `Small: painting uses ${PAINT_SIDE.toLocaleString("en-US")} px`
			: "Too small for puzzles";
	}
	return (
		<div className={cn("text-sm leading-snug", className)}>
			<div className="font-bold tabular-nums">{formatDimensions(size)}</div>
			<div
				className={cn(
					"text-xs",
					isTooSmall
						? "font-semibold text-destructive"
						: "text-(--sea-ink-soft)",
				)}
			>
				{note}
			</div>
		</div>
	);
}

/** The whole picture, never cut off, so its shape can be seen. */
export function Thumb({
	picture,
	className,
}: {
	picture: TPicture;
	className?: string;
}) {
	return (
		<img
			src={picture.smallUrl}
			alt=""
			loading="lazy"
			width={picture.width}
			height={picture.height}
			className={cn("w-full bg-black/5 object-contain", className)}
		/>
	);
}

export function TagList({ tags }: { tags: string[] }) {
	if (tags.length === 0) return null;
	return (
		<div className="mt-1.5 flex flex-wrap gap-1">
			{tags.map((tag) => (
				<span
					key={tag}
					className="rounded-full bg-(--foam) px-2 py-0.5 text-xs font-medium"
				>
					{tag}
				</span>
			))}
		</div>
	);
}

/** Asks before something is deleted, and says what goes with it. */
export function ConfirmButton({
	trigger,
	title,
	description,
	action,
	onConfirm,
}: {
	trigger: ReactElement;
	title: string;
	description: ReactNode;
	action: string;
	onConfirm: () => void;
}) {
	return (
		<AlertDialog>
			<AlertDialogTrigger render={trigger} />
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>{title}</AlertDialogTitle>
					<AlertDialogDescription>{description}</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>Cancel</AlertDialogCancel>
					<AlertDialogAction variant="destructive" onClick={onConfirm}>
						{action}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}

export const plural = (count: number, word: string) =>
	`${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`;
