import { useQuery } from "@tanstack/react-query";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ChevronRight, ImagePlus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { FilterChips } from "#/components/library/FilterChips";
import { LibrarySearch } from "#/components/library/LibrarySearch";
import { PackCover } from "#/components/library/PackCover";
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
import { Button } from "#/components/ui/button";
import { Spinner } from "#/components/ui/spinner";
import { usePuzzleTheme } from "#/hooks/usePuzzleTheme";
import { shownCollectionsQuery } from "#/lib/library/api";
import { searchCollections } from "#/lib/library/search";
import { deletePainting, listPaintings } from "#/lib/paint/browserPages";
import { readPhoto, saveNumberPage } from "#/lib/paint/photo";
import { cn } from "#/lib/utils";
import type { TCollection, TLibraryPack, TPicture } from "#/types/library";
import type { TNumberArt, TSavedCanvas } from "#/types/paint";
import { PhotoToNumbers } from "./PhotoToNumbers";

const route = getRouteApi("/paint/");

const relativeTime = new Intl.RelativeTimeFormat(undefined, {
	numeric: "auto",
});
const TIME_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
	["day", 86_400_000],
	["hour", 3_600_000],
	["minute", 60_000],
];

function formatUpdatedAt(updatedAt: number) {
	const diff = updatedAt - Date.now();
	for (const [unit, ms] of TIME_UNITS) {
		if (Math.abs(diff) >= ms)
			return relativeTime.format(Math.round(diff / ms), unit);
	}
	return "just now";
}

function DeleteCanvasButton({ onDelete }: { onDelete: () => void }) {
	return (
		<AlertDialog>
			<AlertDialogTrigger
				render={
					<Button size="icon" variant="ghost" aria-label="Delete painting" />
				}
			>
				<Trash2 />
			</AlertDialogTrigger>
			<AlertDialogContent size="sm">
				<AlertDialogHeader>
					<AlertDialogTitle>Delete this painting?</AlertDialogTitle>
					<AlertDialogDescription>This can't be undone.</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>Cancel</AlertDialogCancel>
					<AlertDialogAction variant="destructive" onClick={onDelete}>
						Delete
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}

/** Leaves out what's empty, as there would be nothing to paint. */
const withPictures = (collections: TCollection[]) =>
	collections
		.map(({ packs, ...rest }) => ({
			...rest,
			packs: packs.filter(({ pictures }) => pictures.length > 0),
		}))
		.filter(({ packs }) => packs.length > 0);

const countPictures = ({ length }: TPicture[]) =>
	length === 1 ? "1 picture" : `${length} pictures`;

const FOCUS =
	"focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-(--ring)";
const HEADING = "m-0 text-xl font-extrabold tracking-tight";
/** Goes on past the edges of the page on phones, to show that it scrolls. */
const SHELF =
	"-mx-4 mt-3 mb-0 flex list-none gap-3 overflow-x-auto overscroll-x-contain px-4 py-1 [scrollbar-width:none] md:-mx-1 md:gap-4 md:px-1 md:[scrollbar-width:thin]";

/** Pages that were started, last painted first. */
function YourPaintings({
	canvases,
	onDelete,
}: {
	canvases: TSavedCanvas[];
	onDelete: (id: string) => void;
}) {
	return (
		<ul className={SHELF}>
			{canvases.map(({ id, thumbnail, updatedAt }) => (
				<li key={id} className="shrink-0">
					<Link
						to="/paint/$canvasId"
						params={{ canvasId: id }}
						className={cn(
							"block h-36 min-w-28 overflow-hidden rounded-lg border border-(--puzzle-line) bg-white md:h-44",
							FOCUS,
						)}
						aria-label={`Open painting from ${formatUpdatedAt(updatedAt)}`}
					>
						{thumbnail && (
							<img
								src={thumbnail}
								alt=""
								className="mx-auto h-full w-auto max-w-[80vw] object-contain"
							/>
						)}
					</Link>
					<div className="flex items-center justify-between gap-1 text-sm text-muted-foreground">
						{formatUpdatedAt(updatedAt)}
						<DeleteCanvasButton onDelete={() => onDelete(id)} />
					</div>
				</li>
			))}
		</ul>
	);
}

type TPictureChoice = {
	/** The picture that's being opened, if any */
	opening: number | null;
	disabled: boolean;
	onChoose: (picture: TPicture) => void;
};

function PictureButton({
	picture,
	opening,
	disabled,
	onChoose,
}: TPictureChoice & { picture: TPicture }) {
	const { id, title, artist, width, height, smallUrl } = picture;
	return (
		<button
			type="button"
			disabled={disabled}
			onClick={() => onChoose(picture)}
			className={cn(
				"block w-full cursor-pointer touch-manipulation rounded-lg text-left disabled:cursor-default",
				FOCUS,
			)}
		>
			<span
				style={{ aspectRatio: width / height }}
				className="relative block w-full overflow-hidden rounded-lg bg-(--puzzle-panel)"
			>
				<img
					src={smallUrl}
					alt=""
					loading="lazy"
					decoding="async"
					className="block size-full object-cover"
				/>
				{opening === id && (
					<span className="absolute inset-0 grid place-items-center bg-background/60">
						<Spinner className="size-8" />
					</span>
				)}
			</span>
			<span className="mt-2 block truncate text-[0.9375rem] leading-tight font-bold">
				{title}
			</span>
			<span className="mt-0.5 block truncate text-sm text-muted-foreground">
				{artist}
			</span>
		</button>
	);
}

/** One row of a pack, all equally high. Any more scroll sideways. */
function PictureShelf({
	pictures,
	...choice
}: TPictureChoice & { pictures: TPicture[] }) {
	return (
		<ul className={cn(SHELF, "[--row:150px] md:[--row:200px]")}>
			{pictures.map((picture) => (
				<li
					key={picture.id}
					className="max-w-[85vw] shrink-0"
					style={{
						width: `calc(var(--row) * ${picture.width / picture.height})`,
					}}
				>
					<PictureButton picture={picture} {...choice} />
				</li>
			))}
		</ul>
	);
}

/** All pictures, in rows that fill the width. */
function PictureRows({
	pictures,
	...choice
}: TPictureChoice & { pictures: TPicture[] }) {
	return (
		<ul className="mt-4 mb-0 flex list-none flex-wrap gap-x-3 gap-y-5 p-0 [--row:115px] md:gap-x-4 md:gap-y-6 md:[--row:240px]">
			{pictures.map((picture) => {
				const ratio = picture.width / picture.height;
				return (
					<li
						key={picture.id}
						className="min-w-0"
						style={{ flex: `${ratio} 1 calc(var(--row) * ${ratio})` }}
					>
						<PictureButton picture={picture} {...choice} />
					</li>
				);
			})}
			{/* Takes up the rest of the last row, so its pictures don't get huge */}
			<li aria-hidden className="h-0 grow-[100]" />
		</ul>
	);
}

function PackCards({ packs }: { packs: TLibraryPack[] }) {
	return (
		<ul className="m-0 mt-3 grid list-none grid-cols-2 gap-x-3 gap-y-6 p-0 md:grid-cols-3 md:gap-x-4 lg:grid-cols-4">
			{packs.map(({ id, name, pictures }) => (
				<li key={id}>
					<Link
						to="/paint"
						search={{ pack: id }}
						className={cn(
							"block rounded-2xl text-(--sea-ink)! no-underline",
							FOCUS,
						)}
					>
						<PackCover pictures={pictures} />
						<span className="mt-2.5 block text-base leading-tight font-extrabold tracking-tight">
							{name}
						</span>
						<span className="mt-0.5 block text-sm text-muted-foreground">
							{countPictures(pictures)}
						</span>
					</Link>
				</li>
			))}
		</ul>
	);
}

/** Everything in one collection, a row for each pack. */
function PackShelves({
	packs,
	...choice
}: TPictureChoice & { packs: TLibraryPack[] }) {
	return packs.map(({ id, name, pictures }) => (
		<section key={id} aria-label={name}>
			<h2 className={HEADING}>
				<Link
					to="/paint"
					search={{ pack: id }}
					className={cn(
						"inline-flex items-center gap-1 rounded-sm text-(--sea-ink)! no-underline",
						FOCUS,
					)}
				>
					{name}
					<ChevronRight className="size-5" aria-hidden />
				</Link>
			</h2>
			<PictureShelf pictures={pictures} {...choice} />
		</section>
	));
}

/** All pictures of a pack, as a page of its own. */
function PackPictures({
	pack,
	collection,
	...choice
}: TPictureChoice & { pack: TLibraryPack; collection: TCollection }) {
	return (
		<div>
			<header className="flex items-center gap-4 rounded-3xl bg-(--puzzle-band) p-4 md:gap-5 md:px-6 md:py-7">
				<Link
					to="/paint"
					search={{ collection: collection.id }}
					aria-label={collection.name}
					title={collection.name}
					className={cn(
						"grid size-12 shrink-0 place-items-center rounded-full bg-(--puzzle-surface) text-(--sea-ink)!",
						FOCUS,
					)}
				>
					<ArrowLeft className="size-5" aria-hidden />
				</Link>
				<div className="min-w-0 flex-1">
					<h1 className="m-0 text-2xl leading-[1.05] font-extrabold tracking-tight text-balance sm:text-4xl md:text-5xl">
						{pack.name}
					</h1>
					<p className="mt-1.5 mb-0 text-[0.9375rem] font-semibold">
						{countPictures(pack.pictures)} from {collection.name}
					</p>
				</div>
			</header>
			<PictureRows pictures={pack.pictures} {...choice} />
		</div>
	);
}

/** The library: packs by collection, a collection's pictures, or a search. */
function LibraryPictures({
	collections,
	...choice
}: TPictureChoice & { collections: TCollection[] }) {
	const search = route.useSearch();
	const navigate = route.useNavigate();
	const [query, setQuery] = useState("");
	const hasChoice = collections.length > 1;
	// None if it has since been deleted or hidden
	const chosen = hasChoice
		? collections.find(({ id }) => id === search.collection)
		: collections[0];
	const isSearching = query.trim() !== "";
	const found = searchCollections(chosen ? [chosen] : collections, query);

	return (
		<div className="flex flex-col gap-7 md:gap-9">
			<div className="flex flex-col gap-3 md:flex-row md:items-start">
				<LibrarySearch query={query} onChange={setQuery} />
				{hasChoice && (
					<FilterChips
						label="Collections"
						options={collections}
						chosen={chosen?.id}
						onChoose={(collection) =>
							navigate({
								search: { collection },
								replace: true,
								resetScroll: false,
							})
						}
						className="md:flex-wrap"
					/>
				)}
			</div>
			{chosen && !isSearching ? (
				<PackShelves packs={chosen.packs} {...choice} />
			) : (
				found.collections.map(({ id, name, packs }) => (
					<section key={id} aria-label={name}>
						<h2 className={HEADING}>{name}</h2>
						<PackCards packs={packs} />
					</section>
				))
			)}
			{isSearching && found.pictures.length > 0 && (
				<section aria-label="Pictures">
					<h2 className={HEADING}>Pictures</h2>
					<PictureRows pictures={found.pictures} {...choice} />
				</section>
			)}
			{isSearching && !found.collections.length && !found.pictures.length && (
				<p className="m-0 py-10 text-center text-muted-foreground">
					Nothing matches "{query.trim()}".
				</p>
			)}
		</div>
	);
}

export function PaintCanvasPicker() {
	const navigate = useNavigate();
	const [canvases, setCanvases] = useState<TSavedCanvas[] | null>(null);
	const [loadError, setLoadError] = useState(false);
	const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null);
	const [photoStatus, setPhotoStatus] = useState<"idle" | "busy" | "error">(
		"idle",
	);
	const [opening, setOpening] = useState<number | null>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);

	const { pack: packId } = route.useSearch();
	const library = useQuery({
		...shownCollectionsQuery("paint"),
		select: withPictures,
		staleTime: 60_000,
	});
	usePuzzleTheme();

	useEffect(() => {
		let cancelled = false;
		listPaintings()
			.then((list) => !cancelled && setCanvases(list))
			.catch((err) => {
				console.error("Failed to list paintings", err);
				if (!cancelled) setLoadError(true);
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const handleDelete = async (id: string) => {
		try {
			await deletePainting(id);
			setCanvases((prev) => prev?.filter((c) => c.id !== id) ?? null);
		} catch (err) {
			console.error("Failed to delete the painting", err);
		}
	};

	const choosePhoto = async (
		source: File | string,
		id: number | null = null,
	) => {
		setOpening(id);
		setPhotoStatus("busy");
		try {
			setPhoto(await readPhoto(source));
			setPhotoStatus("idle");
		} catch (err) {
			console.error("Failed to open the picture", err);
			setPhotoStatus("error");
		}
	};

	const start = async (art: TNumberArt) => {
		const canvasId = crypto.randomUUID();
		await saveNumberPage(canvasId, art);
		navigate({ to: "/paint/$canvasId", params: { canvasId } });
	};

	const isFindingPack = packId !== undefined && library.isPending;
	const isBusy = photoStatus === "busy";
	const choice: TPictureChoice = {
		opening: isBusy ? opening : null,
		disabled: isBusy,
		onChoose: ({ id, fullUrl }) => choosePhoto(fullUrl, id),
	};
	// None if it has since been deleted or hidden
	const opened = library.data
		?.flatMap((collection) =>
			collection.packs.map((pack) => ({ pack, collection })),
		)
		.find(({ pack }) => pack.id === packId);

	return (
		<main className="page-wrap flex flex-col gap-7 pt-4 pb-8 text-(--sea-ink) md:gap-9 md:pt-6">
			{!opened && !isFindingPack && (
				<>
					{(loadError || (canvases && canvases.length > 0)) && (
						<section aria-label="Your paintings">
							<h2 className={HEADING}>Your paintings</h2>
							{loadError ? (
								<p className="text-sm">Couldn't load your saved paintings.</p>
							) : (
								<YourPaintings
									canvases={canvases ?? []}
									onDelete={handleDelete}
								/>
							)}
						</section>
					)}

					<header className="flex flex-col overflow-hidden rounded-3xl bg-(--puzzle-band) md:h-76 md:flex-row-reverse">
						{/* Made with the site's own converter, from Van Gogh's Irises */}
						<img
							src="/paint/half-painted.webp"
							alt=""
							className="block h-44 w-full object-cover object-[50%_45%] md:h-full md:w-[58%]"
						/>
						<div className="flex flex-1 flex-col items-start justify-center gap-4 p-5 md:p-9">
							<h1 className="m-0 text-3xl leading-[1.05] font-extrabold tracking-tight text-balance md:text-5xl">
								Paint by number
							</h1>
							<p className="m-0 text-pretty">
								Turn a photo of yours into a numbered page, or pick a picture
								below.
							</p>
							<button
								type="button"
								disabled={isBusy}
								onClick={() => fileInputRef.current?.click()}
								className={cn(
									"flex h-12 cursor-pointer touch-manipulation items-center gap-2.5 rounded-full bg-(--tile-solid-bg) px-5.5 font-bold text-(--tile-solid-ink) hover:bg-(--tile-solid-hover) disabled:cursor-default",
									FOCUS,
								)}
							>
								{isBusy && opening === null ? (
									<Spinner />
								) : (
									<ImagePlus className="size-5" aria-hidden />
								)}
								Choose a photo
							</button>
						</div>
					</header>
				</>
			)}
			<output
				className={cn(
					"-mt-3 text-sm font-semibold",
					photoStatus !== "error" && "sr-only",
				)}
			>
				{photoStatus === "error" &&
					"That picture couldn't be opened. Try another."}
			</output>

			{library.isError && !library.data && (
				<p className="m-0 flex flex-wrap items-center gap-3 text-sm">
					Couldn't load the pictures.
					<Button size="sm" variant="outline" onClick={() => library.refetch()}>
						Try again
					</Button>
				</p>
			)}
			{library.isPending && <Spinner className="mx-auto my-10 size-8" />}
			{opened ? (
				<PackPictures {...opened} {...choice} />
			) : (
				library.data &&
				library.data.length > 0 && (
					<LibraryPictures collections={library.data} {...choice} />
				)
			)}
			<p className="m-0 text-sm text-muted-foreground">
				Your paintings stay in this browser, on this device.
			</p>
			<PhotoToNumbers
				photo={photo}
				onClose={() => setPhoto(null)}
				onStart={start}
			/>
			<input
				ref={fileInputRef}
				type="file"
				accept="image/*"
				hidden
				onChange={(e) => {
					const file = e.target.files?.[0];
					// Clear it so choosing the same file again still fires a change
					e.target.value = "";
					if (file) void choosePhoto(file);
				}}
			/>
		</main>
	);
}
