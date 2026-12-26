import { Link, useNavigate } from "@tanstack/react-router";
import { ImagePlus, Images, Trash2 } from "lucide-react";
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
import { waitForSaves } from "#/lib/paint/autosave";
import { PATTERNS } from "#/lib/paint/diagrams";
import { importImage } from "#/lib/paint/import";
import {
	deletePainting,
	listPaintings,
	savePainting,
} from "#/lib/paint/library";
import { createNumberPage } from "#/lib/paint/photo";
import { PICTURES, pictureSvg, svgDataUrl } from "#/lib/paint/pictures";
import type { TNumberArt, TPaintDocument, TSavedCanvas } from "#/types/paint";
import { PaintThumbnail } from "./PaintThumbnail";
import { PhotoToNumbers } from "./PhotoToNumbers";

// Size the pattern previews are generated at; the SVG scales them down
const PREVIEW_SIZE = { width: 800, height: 800 };
const PICTURE_PREVIEWS = PICTURES.map((picture) => ({
	id: picture.id,
	name: picture.name,
	src: svgDataUrl(pictureSvg(picture, 400)),
}));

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
			<AlertDialogTrigger asChild>
				<Button size="icon" variant="ghost" aria-label="Delete painting">
					<Trash2 />
				</Button>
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

function TemplateTile({
	name,
	onClick,
	children,
}: {
	name: string;
	onClick: () => void;
	children?: React.ReactNode;
}) {
	return (
		<button type="button" onClick={onClick} className={TILE}>
			<div className="aspect-square w-full overflow-hidden border-b border-(--line) bg-white">
				{children}
			</div>
			<div className="px-3 py-2.5 font-bold sm:px-4">{name}</div>
		</button>
	);
}

export function PaintCanvasPicker() {
	const navigate = useNavigate();
	const [patterns] = useState(() =>
		PATTERNS.map(({ id, name, generate }) => ({
			id,
			name,
			regions: generate(PREVIEW_SIZE.width, PREVIEW_SIZE.height),
		})),
	);
	const [canvases, setCanvases] = useState<TSavedCanvas[] | null>(null);
	const [loadError, setLoadError] = useState(false);
	const [importStatus, setImportStatus] = useState<"idle" | "busy" | "error">(
		"idle",
	);
	const [numbersOpen, setNumbersOpen] = useState(false);
	const fileInputRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		let cancelled = false;
		waitForSaves()
			.then(listPaintings)
			.then((list) => !cancelled && setCanvases(list))
			.catch((err) => {
				console.error("Failed to list paintings", err);
				if (!cancelled) setLoadError(true);
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const handleDelete = async (canvas: TSavedCanvas) => {
		try {
			await deletePainting(canvas);
			setCanvases((prev) => prev?.filter((c) => c.id !== canvas.id) ?? null);
		} catch (err) {
			console.error("Failed to delete the painting", err);
		}
	};

	const start = (template: string) =>
		navigate({
			to: "/paint/$canvasId",
			params: { canvasId: crypto.randomUUID() },
			search: { template },
		});

	/** Saved up front: unlike the templates, it can't be recreated from an id. */
	const saveAndOpen = async (document: TPaintDocument) => {
		const canvasId = crypto.randomUUID();
		await savePainting(canvasId, document);
		navigate({ to: "/paint/$canvasId", params: { canvasId } });
	};

	const startNumbers = async (art: TNumberArt) =>
		saveAndOpen(await createNumberPage(art));

	const handleImport = async (file: File) => {
		setImportStatus("busy");
		try {
			await saveAndOpen(await importImage(file));
		} catch (err) {
			console.error("Failed to import the image", err);
			setImportStatus("error");
		}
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
							{canvases?.map((canvas) => {
								const { id, thumbnail, legacy, updatedAt, browserOnly } =
									canvas;
								return (
									<div key={id} className={TILE}>
										<Link
											to="/paint/$canvasId"
											params={{ canvasId: id }}
											className="block aspect-square overflow-hidden border-b border-(--line) bg-white"
											aria-label={`Open painting from ${formatUpdatedAt(updatedAt)}`}
										>
											{thumbnail ? (
												<img
													src={thumbnail}
													alt=""
													className="size-full object-contain"
												/>
											) : (
												legacy && <PaintThumbnail {...legacy} />
											)}
										</Link>
										<div className="flex items-center justify-between gap-1 py-1 pr-1 pl-3 text-sm sm:pl-4">
											<div>
												{formatUpdatedAt(updatedAt)}
												{browserOnly && (
													<div className="text-xs opacity-75">
														Only on this device
													</div>
												)}
											</div>
											<DeleteCanvasButton
												onDelete={() => handleDelete(canvas)}
											/>
										</div>
									</div>
								);
							})}
						</div>
					)}
				</section>
			)}

			<h1 className={HEADING}>Pick a picture</h1>
			<section className={TILE_GRID}>
				<TemplateTile name="Blank page" onClick={() => start("blank")} />
				<button
					type="button"
					onClick={() => setNumbersOpen(true)}
					className={TILE}
				>
					<div className="flex aspect-square w-full flex-col items-center justify-center gap-3 border-b border-(--line) bg-(--foam) p-4 text-center text-sm">
						<Images className="size-8" />
						Turn a photo into numbered areas to color in
					</div>
					<div className="px-3 py-2.5 font-bold sm:px-4">Paint by number</div>
				</button>
				<button
					type="button"
					disabled={importStatus === "busy"}
					onClick={() => fileInputRef.current?.click()}
					className={TILE}
				>
					<div className="flex aspect-square w-full flex-col items-center justify-center gap-3 border-b border-(--line) bg-(--foam) p-4 text-center text-sm">
						{importStatus === "busy" ? (
							<Spinner className="size-8" />
						) : (
							<ImagePlus className="size-8" />
						)}
						<output>
							{importStatus === "error"
								? "That image couldn't be opened. Try another."
								: "Paint over a photo or your own line art"}
						</output>
					</div>
					<div className="px-3 py-2.5 font-bold sm:px-4">Your own image</div>
				</button>
				{PICTURE_PREVIEWS.map(({ id, name, src }) => (
					<TemplateTile key={id} name={name} onClick={() => start(id)}>
						<img src={src} alt="" className="size-full" />
					</TemplateTile>
				))}
				{patterns.map(({ id, name, regions }) => (
					<TemplateTile key={id} name={name} onClick={() => start(id)}>
						<PaintThumbnail regions={regions} />
					</TemplateTile>
				))}
			</section>
			<PhotoToNumbers
				open={numbersOpen}
				onOpenChange={setNumbersOpen}
				onStart={startNumbers}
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
					if (file) void handleImport(file);
				}}
			/>
		</main>
	);
}
