import { Link } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { puzzleThumbUrl, type TPuzzleImage } from "#/lib/puzzle/images";
import type { TProgressIndex } from "#/lib/puzzle/storage";
import { ProgressRing } from "./ProgressRing";
import { describeSize, percentDone, sizesOf, type TSizeState } from "./sizes";

function SizeBadge({ size }: { size: TSizeState }) {
	const isGoing = size.progress && !size.progress.isDone;
	return (
		<span
			className={`flex h-8 items-center gap-1.5 rounded-full pr-1.5 pl-3 text-sm font-extrabold text-(--sea-ink) tabular-nums ${isGoing ? "bg-(--puzzle-surface)" : "bg-(--puzzle-band)"}`}
		>
			{size.count.toLocaleString()}
			{isGoing ? (
				<ProgressRing share={percentDone(size) / 100} className="size-5.5" />
			) : (
				<Check className="size-4.5" aria-hidden />
			)}
		</span>
	);
}

/**
 * Pictures in their own proportions, in rows that fill the width. Each grows
 * along with how wide it is, which leaves all of a row equally high.
 */
export function PictureGrid({
	pictures,
	progress,
	packIdOf,
}: {
	pictures: TPuzzleImage[];
	progress: TProgressIndex;
	/** The pack to open a picture in */
	packIdOf: (image: TPuzzleImage) => string;
}) {
	return (
		<ul className="m-0 flex list-none flex-wrap gap-2.5 p-0 [--row:130px] md:gap-3.5 md:[--row:215px]">
			{pictures.map((image) => {
				const ratio = image.width / image.height;
				const sizes = sizesOf(image.id, progress);
				const label = [
					`${image.title} by ${image.artist}`,
					...sizes.map((size) => describeSize(size.count, size)),
				].join(", ");
				return (
					<li
						key={image.id}
						style={{ flex: `${ratio} 1 calc(var(--row) * ${ratio})` }}
					>
						<Link
							to="/puzzle/pack/$packId"
							params={{ packId: packIdOf(image) }}
							search={{ art: image.id }}
							resetScroll={false}
							aria-label={label}
							title={image.title}
							style={{ aspectRatio: ratio }}
							className="relative block overflow-hidden rounded-2xl bg-(--puzzle-panel) focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-(--ring)"
						>
							<img
								src={puzzleThumbUrl(image.id)}
								alt=""
								loading="lazy"
								decoding="async"
								className="block h-full w-full object-cover"
							/>
							<span className="absolute inset-x-2 bottom-2 flex flex-wrap justify-end gap-1.5">
								{sizes.map((size) => (
									<SizeBadge key={size.count} size={size} />
								))}
							</span>
						</Link>
					</li>
				);
			})}
			{/* Takes up the rest of the last row, so its pictures don't get huge */}
			<li aria-hidden className="h-0 grow-[100]" />
		</ul>
	);
}
