import type { ReactNode } from "react";
import {
	COLLECTIONS,
	type TCollection,
	type TPack,
} from "#/lib/pictures/library";

export function PackGrid({
	packs,
	children,
}: {
	packs: TPack[];
	/** The link to a pack */
	children: (pack: TPack) => ReactNode;
}) {
	return (
		<ul className="m-0 grid list-none grid-cols-2 gap-x-3 gap-y-6 p-0 md:grid-cols-3 md:gap-x-4 lg:grid-cols-4">
			{packs.map((pack) => (
				<li key={pack.id}>{children(pack)}</li>
			))}
		</ul>
	);
}

/** Two rows on a wide screen */
const MAX_SHOWN = 8;

/** Packs under the name of the collection they're in. */
export function PacksByCollection({
	packs,
	showAll,
	renderName,
	children,
}: {
	packs: TPack[];
	/** Otherwise, only the first few of each collection */
	showAll: boolean;
	/** The link to a collection. `more` is how many packs aren't shown */
	renderName: (collection: TCollection, more: number) => ReactNode;
	children: (pack: TPack) => ReactNode;
}) {
	return COLLECTIONS.map((collection) => {
		const own = packs.filter((pack) => pack.collection === collection);
		if (!own.length) return null;
		const shown = showAll ? own : own.slice(0, MAX_SHOWN);
		return (
			<section key={collection.id} aria-label={collection.name}>
				{renderName(collection, own.length - shown.length)}
				<PackGrid packs={shown}>{children}</PackGrid>
			</section>
		);
	});
}
