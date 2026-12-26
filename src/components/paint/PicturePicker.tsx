import { getRouteApi, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { Credit } from "#/components/pictures/Credit";
import { PackCard } from "#/components/pictures/PackCard";
import { PacksByCollection } from "#/components/pictures/PackGrid";
import { Button } from "#/components/ui/button";
import {
	COLLECTIONS,
	getPack,
	PACKS,
	type TPack,
	thumbUrl,
} from "#/lib/pictures/library";
import { TILE, TILE_GRID } from "./tiles";

const route = getRouteApi("/paint/");

const TITLE = "m-0 text-lg font-bold text-(--sea-ink)";

function BackToPacks() {
	return (
		<Button asChild variant="outline" size="icon">
			<Link
				to="/paint"
				resetScroll={false}
				aria-label="All packs"
				title="All packs"
				className="text-(--sea-ink)!"
			>
				<ArrowLeft aria-hidden />
			</Link>
		</Button>
	);
}

function PackPictures({
	pack,
	disabled,
	onChoose,
}: {
	pack: TPack;
	disabled: boolean;
	onChoose: (id: string) => void;
}) {
	return (
		<section aria-label={pack.name}>
			<div className="mb-3 flex items-center gap-3">
				<BackToPacks />
				<h2 className={TITLE}>{pack.name}</h2>
			</div>
			<div className={TILE_GRID}>
				{pack.pictures.map(({ id, title, artist }) => (
					<button
						key={id}
						type="button"
						disabled={disabled}
						onClick={() => onChoose(id)}
						className={TILE}
					>
						<img
							src={thumbUrl(id)}
							alt=""
							loading="lazy"
							className="aspect-square w-full border-b border-(--line) object-cover"
						/>
						<div className="px-3 py-2.5 text-sm sm:px-4">
							<div className="font-bold">{title}</div>
							{artist}
						</div>
					</button>
				))}
			</div>
			<p className="mt-4 mb-0 text-sm text-muted-foreground">
				<Credit collection={pack.collection} />
			</p>
		</section>
	);
}

/** Packs of pictures to paint, or the pictures in the one that's open. */
export function PicturePicker({
	disabled,
	onChoose,
}: {
	disabled: boolean;
	onChoose: (pictureId: string) => void;
}) {
	const { pack: packId, collection: collectionId } = route.useSearch();
	const pack = packId && getPack(packId);
	if (pack) {
		return <PackPictures pack={pack} disabled={disabled} onChoose={onChoose} />;
	}
	return (
		<div className="flex flex-col gap-8">
			<PacksByCollection
				packs={
					collectionId
						? PACKS.filter(({ collection }) => collection.id === collectionId)
						: PACKS
				}
				showAll={!!collectionId || COLLECTIONS.length === 1}
				renderName={(collection, more) => (
					<div className="mb-3 flex items-center gap-3">
						{collectionId && <BackToPacks />}
						<h2 className={TITLE}>
							{collectionId
								? collection.name
								: `Or pick from ${collection.name}`}
						</h2>
						{more > 0 && (
							<Link
								to="/paint"
								search={{ collection: collection.id }}
								resetScroll={false}
								className="ml-auto text-sm font-bold text-(--sea-ink)!"
							>
								See {more} more
							</Link>
						)}
					</div>
				)}
			>
				{(each) => (
					<Link
						to="/paint"
						search={{ pack: each.id }}
						resetScroll={false}
						className="block rounded-2xl text-(--sea-ink)! no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)"
					>
						<PackCard pack={each} />
					</Link>
				)}
			</PacksByCollection>
		</div>
	);
}
