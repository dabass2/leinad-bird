import { cn } from "#/lib/utils";

/** A row of choices to narrow a page down by. Scrolls sideways on phones. */
export function FilterChips({
	label,
	options,
	chosen,
	onChoose,
	className,
}: {
	label: string;
	options: { id: number; name: string }[];
	/** All of them when left out */
	chosen: number | undefined;
	onChoose: (id: number | undefined) => void;
	className?: string;
}) {
	return (
		<div
			role="toolbar"
			aria-label={label}
			className={cn(
				"-mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] md:m-0 md:p-0.5",
				className,
			)}
		>
			{[{ id: undefined, name: "All" }, ...options].map(({ id, name }) => (
				<button
					key={id ?? "all"}
					type="button"
					aria-pressed={id === chosen}
					onClick={() => onChoose(id)}
					className={cn(
						"h-11 shrink-0 cursor-pointer rounded-full border px-4.5 text-[0.9375rem] font-bold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-(--ring)",
						id === chosen
							? "border-(--tile-solid-bg) bg-(--tile-solid-bg) text-(--tile-solid-ink)"
							: "border-(--puzzle-line) bg-(--puzzle-control)",
					)}
				>
					{name}
				</button>
			))}
		</div>
	);
}
