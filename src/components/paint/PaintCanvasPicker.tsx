import { useQuery } from "@tanstack/react-query";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { ImagePlus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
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
import { FilterChips } from "#/components/ui/filter-chips";
import { Spinner } from "#/components/ui/spinner";
import { usePuzzleTheme } from "#/hooks/usePuzzleTheme";
import { shownCollectionsQuery } from "#/lib/library/api";
import { deletePainting, listPaintings } from "#/lib/paint/browserPages";
import { toPaintCategories } from "#/lib/paint/categories";
import { readPhoto, saveNumberPage } from "#/lib/paint/photo";
import { cn } from "#/lib/utils";
import type { TPicture } from "#/types/library";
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

/** One row of a category, all equally high. Any more scroll sideways. */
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

/** All of a category, in rows that fill the width. */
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

/** Pictures from the library, by category. */
function LibraryPictures(choice: TPictureChoice) {
	const { category } = route.useSearch();
	const navigate = route.useNavigate();
	const { data, isError, refetch } = useQuery({
		...shownCollectionsQuery("paint"),
		staleTime: 60_000,
	});
	if (isError && !data) {
		return (
			<p className="m-0 flex flex-wrap items-center gap-3 text-sm">
				Couldn't load the pictures.
				<Button size="sm" variant="outline" onClick={() => refetch()}>
					Try again
				</Button>
			</p>
		);
	}
	if (!data) return <Spinner className="mx-auto my-10 size-8" />;
	const categories = toPaintCategories(data);
	if (!categories.length) return null;
	// None if it has since been deleted or hidden
	const chosen = categories.find(({ id }) => id === category);
	return (
		<div className="flex flex-col gap-7 md:gap-9">
			{categories.length > 1 && (
				<FilterChips
					label="Categories"
					options={categories}
					chosen={chosen?.id}
					onChoose={(id) =>
						navigate({
							search: { category: id },
							replace: true,
							resetScroll: false,
						})
					}
					className="-mb-2 md:flex-wrap"
				/>
			)}
			{chosen ? (
				<section aria-label={chosen.name}>
					<h2 className={HEADING}>{chosen.name}</h2>
					<PictureRows pictures={chosen.pictures} {...choice} />
				</section>
			) : (
				categories.map(({ id, name, pictures }) => (
					<section key={id} aria-label={name}>
						<h2 className={HEADING}>{name}</h2>
						<PictureShelf pictures={pictures} {...choice} />
					</section>
				))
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

	const isBusy = photoStatus === "busy";
	return (
		<main className="page-wrap flex flex-col gap-7 pt-4 pb-8 text-(--sea-ink) md:gap-9 md:pt-6">
			{(loadError || (canvases && canvases.length > 0)) && (
				<section aria-label="Your paintings">
					<h2 className={HEADING}>Your paintings</h2>
					{loadError ? (
						<p className="text-sm">Couldn't load your saved paintings.</p>
					) : (
						<YourPaintings canvases={canvases ?? []} onDelete={handleDelete} />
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
						Turn a photo of yours into a numbered page, or pick a picture below.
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
			<output
				className={cn(
					"-mt-3 text-sm font-semibold",
					photoStatus !== "error" && "sr-only",
				)}
			>
				{photoStatus === "error" &&
					"That picture couldn't be opened. Try another."}
			</output>

			<LibraryPictures
				opening={isBusy ? opening : null}
				disabled={isBusy}
				onChoose={({ id, fullUrl }) => choosePhoto(fullUrl, id)}
			/>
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
