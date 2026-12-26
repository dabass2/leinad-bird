import { cn } from "#/lib/utils";

/** A circle that fills up. Purely visual, so say the same in words nearby. */
export function ProgressRing({
	share,
	className,
}: {
	/** 0–1 */
	share: number;
	className?: string;
}) {
	const circle = {
		cx: 12,
		cy: 12,
		r: 9.5,
		fill: "none",
		strokeWidth: 4,
	};
	return (
		<svg
			aria-hidden="true"
			viewBox="0 0 24 24"
			className={cn("size-6 shrink-0 -rotate-90 text-primary", className)}
		>
			<circle {...circle} className="stroke-(--puzzle-line)" />
			{share > 0 && (
				<circle
					{...circle}
					pathLength={100}
					// A sliver shows that it's been started
					strokeDasharray={`${Math.max(2, share * 100)} 100`}
					className="stroke-current"
				/>
			)}
		</svg>
	);
}
