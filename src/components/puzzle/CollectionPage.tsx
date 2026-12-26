import { getRouteApi } from "@tanstack/react-router";
import { useState } from "react";
import { Credit } from "#/components/pictures/Credit";
import { PackGrid } from "#/components/pictures/PackGrid";
import { usePuzzleTheme } from "#/hooks/usePuzzleTheme";
import { getCollection, PICTURES } from "#/lib/pictures/library";
import { readProgress } from "#/lib/puzzle/storage";
import { PackLink } from "./PackLink";
import { PageHeader } from "./PageHeader";
import { countFinished } from "./sizes";

const route = getRouteApi("/puzzle/collection/$collectionId");

/** All packs in a collection. */
export function CollectionPage() {
	const collection = getCollection(route.useParams().collectionId);
	const [progress] = useState(() => readProgress(PICTURES));
	usePuzzleTheme();
	// The route has redirected already then
	if (!collection) return null;
	// Once each, as pictures can be in several packs
	const pictures = [
		...new Set(collection.packs.flatMap((pack) => pack.pictures)),
	];
	const finished = countFinished({ pictures }, progress);

	return (
		<main className="page-wrap flex flex-col gap-4 pt-4 pb-8 md:gap-6 md:pt-6">
			<PageHeader title={collection.name} share={finished / pictures.length}>
				{finished
					? `${finished} of ${pictures.length} pictures done`
					: `${collection.packs.length} packs, ${pictures.length} pictures`}
			</PageHeader>
			<p className="m-0 max-w-prose">{collection.description}</p>
			<PackGrid packs={collection.packs}>
				{(pack) => <PackLink pack={pack} progress={progress} />}
			</PackGrid>
			<p className="mt-4 mb-0 text-sm text-muted-foreground">
				<Credit collection={collection} />
			</p>
		</main>
	);
}
