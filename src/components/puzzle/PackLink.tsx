import { Link } from "@tanstack/react-router";
import { PackCard } from "#/components/pictures/PackCard";
import type { TPack } from "#/lib/pictures/library";
import type { TProgressIndex } from "#/lib/puzzle/storage";
import { ProgressRing } from "./ProgressRing";
import { countFinished } from "./sizes";

/** A pack's cover, with how much of it is finished. */
export function PackLink({
	pack,
	progress,
}: {
	pack: TPack;
	progress: TProgressIndex;
}) {
	const finished = countFinished(pack, progress);
	const total = pack.pictures.length;
	return (
		<Link
			to="/puzzle/pack/$packId"
			params={{ packId: pack.id }}
			className="block rounded-2xl text-(--sea-ink)! no-underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-(--ring)"
		>
			<PackCard
				pack={pack}
				note={finished ? `${finished} of ${total} done` : undefined}
			>
				{finished > 0 && (
					<ProgressRing share={finished / total} className="size-7.5" />
				)}
			</PackCard>
		</Link>
	);
}
