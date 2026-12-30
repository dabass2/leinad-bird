import { Slider as SliderPrimitive } from "@base-ui/react/slider";

import { cn } from "#/lib/utils";

/** `value` has a number for each thumb. */
function Slider({
	className,
	"aria-label": label,
	"aria-labelledby": labelledBy,
	...props
}: SliderPrimitive.Root.Props<readonly number[]> & { className?: string }) {
	return (
		<SliderPrimitive.Root
			data-slot="slider"
			// Keeps the thumb inside the track at both ends
			thumbAlignment="edge"
			{...props}
		>
			<SliderPrimitive.Control
				className={cn(
					"relative flex w-full touch-none items-center select-none data-disabled:opacity-50",
					className,
				)}
			>
				<SliderPrimitive.Track
					data-slot="slider-track"
					className="relative h-1.5 w-full grow rounded-full bg-muted"
				>
					<SliderPrimitive.Indicator
						data-slot="slider-range"
						className="h-full rounded-full bg-primary"
					/>
					{(props.value ?? props.defaultValue ?? [0]).map((_, i) => (
						<SliderPrimitive.Thumb
							data-slot="slider-thumb"
							key={i}
							index={i}
							// The thumb holds the actual input, so it needs the name.
							aria-label={label}
							aria-labelledby={labelledBy}
							className="block size-4 shrink-0 rounded-full border border-primary bg-white shadow-sm ring-ring/50 transition-[color,box-shadow] hover:ring-4 has-focus-visible:ring-4 data-disabled:pointer-events-none"
						/>
					))}
				</SliderPrimitive.Track>
			</SliderPrimitive.Control>
		</SliderPrimitive.Root>
	);
}

export { Slider };
