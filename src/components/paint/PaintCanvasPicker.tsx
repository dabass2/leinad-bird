import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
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
import { Spinner } from "#/components/ui/spinner";
import { shownCollectionsQuery } from "#/lib/library/api";
import { deletePainting, listPaintings } from "#/lib/paint/browserPages";
import { readPhoto, saveNumberPage } from "#/lib/paint/photo";
import type { TPicture } from "#/types/library";
import type { TNumberArt, TSavedCanvas } from "#/types/paint";
import { PhotoToNumbers } from "./PhotoToNumbers";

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

const TILE =
	"flex cursor-pointer touch-manipulation flex-col overflow-hidden rounded-2xl border border-(--line) bg-(--surface) text-left text-(--sea-ink) transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)";
const TILE_GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4";
const HEADING =
	"m-0 mb-3 text-3xl font-extrabold tracking-tight text-(--sea-ink)";

/** Pictures from the library, by collection. */
function LibraryPictures({
	disabled,
	onChoose,
}: {
	disabled: boolean;
	onChoose: (picture: TPicture) => void;
}) {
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
	if (!data) return <Spinner className="size-8" />;
	const collections = data
		.map(({ packs, ...rest }) => ({
			...rest,
			packs: packs.filter(({ pictures }) => pictures.length > 0),
		}))
		.filter(({ packs }) => packs.length > 0);
	if (!collections.length) return null;
	return (
		<>
			<h2 className="m-0 mb-3 text-lg font-bold text-(--sea-ink)">
				Or pick a picture
			</h2>
			{collections.map(({ id, name, packs }) => (
				<section key={id} className="mb-8">
					<h3 className="m-0 mb-3 font-bold text-(--sea-ink)">{name}</h3>
					{packs.map((pack) => (
						<div key={pack.id} className="mb-5">
							{packs.length > 1 && (
								<h4 className="m-0 mb-2 text-sm font-semibold">{pack.name}</h4>
							)}
							<div className={TILE_GRID}>
								{pack.pictures.map((picture) => (
									<button
										key={picture.id}
										type="button"
										disabled={disabled}
										onClick={() => onChoose(picture)}
										className={TILE}
									>
										<img
											src={picture.smallUrl}
											alt=""
											loading="lazy"
											className="aspect-square w-full border-b border-(--line) object-cover"
										/>
										<div className="px-3 py-2.5 text-sm sm:px-4">
											<div className="font-bold">{picture.title}</div>
											{picture.artist}
										</div>
									</button>
								))}
							</div>
						</div>
					))}
				</section>
			))}
		</>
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
	const fileInputRef = useRef<HTMLInputElement>(null);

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

	const choosePhoto = async (source: File | string) => {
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

	return (
		<main className="page-wrap px-4 pt-8 pb-8">
			{(loadError || (canvases && canvases.length > 0)) && (
				<section className="mb-8">
					<h2 className={HEADING}>Your paintings</h2>
					{loadError ? (
						<p className="text-sm">Couldn't load your saved paintings.</p>
					) : (
						<div className={TILE_GRID}>
							{canvases?.map(({ id, thumbnail, updatedAt }) => (
								<div key={id} className={TILE}>
									<Link
										to="/paint/$canvasId"
										params={{ canvasId: id }}
										className="block aspect-square overflow-hidden border-b border-(--line) bg-white"
										aria-label={`Open painting from ${formatUpdatedAt(updatedAt)}`}
									>
										{thumbnail && (
											<img
												src={thumbnail}
												alt=""
												className="size-full object-contain"
											/>
										)}
									</Link>
									<div className="flex items-center justify-between gap-1 py-1 pr-1 pl-3 text-sm sm:pl-4">
										{formatUpdatedAt(updatedAt)}
										<DeleteCanvasButton onDelete={() => handleDelete(id)} />
									</div>
								</div>
							))}
						</div>
					)}
				</section>
			)}

			<h1 className={HEADING}>Paint by number</h1>
			<p className="mt-0 mb-4 max-w-prose">
				Pick a photo and it becomes a numbered page to color in. Your paintings
				stay in this browser, on this device.
			</p>
			<div className="mb-8 flex flex-wrap items-center gap-3">
				<Button
					size="lg"
					disabled={photoStatus === "busy"}
					onClick={() => fileInputRef.current?.click()}
				>
					{photoStatus === "busy" ? <Spinner /> : <ImagePlus />}
					Choose a photo
				</Button>
				<output className="text-sm">
					{photoStatus === "error" &&
						"That picture couldn't be opened. Try another."}
				</output>
			</div>
			<LibraryPictures
				disabled={photoStatus === "busy"}
				onChoose={({ fullUrl }) => choosePhoto(fullUrl)}
			/>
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
