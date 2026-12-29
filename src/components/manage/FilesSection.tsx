import { useQuery } from "@tanstack/react-query";
import { ImagePlus, RotateCcw, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "#/components/ui/button";
import { Spinner } from "#/components/ui/spinner";
import {
	api,
	collectionsQuery,
	picturesQuery,
	useChange,
} from "#/lib/library/api";
import { formatBytes } from "#/lib/library/sizes";
import type { TPicture } from "#/types/library";
import { PictureDialog } from "./PictureDialog";
import { usePictureFilter } from "./PictureFilter";
import {
	ConfirmButton,
	Dimensions,
	ErrorText,
	GRID,
	PANEL,
	plural,
	TagList,
	Thumb,
} from "./parts";
import { UploadPanel } from "./UploadPanel";
import { useUploads } from "./useUploads";

const ACCEPT = "image/jpeg,image/png,image/webp";

export function FilesSection() {
	const { data: pictures, error } = useQuery(picturesQuery);
	const uploads = useUploads();
	const fileInput = useRef<HTMLInputElement>(null);
	const [showTrash, setShowTrash] = useState(false);
	const [openId, setOpenId] = useState<number | null>(null);

	const kept = pictures?.filter((picture) => !picture.inTrash) ?? [];
	const trash = pictures?.filter((picture) => picture.inTrash) ?? [];
	const { found, controls } = usePictureFilter(kept);
	const opened = kept.find((picture) => picture.id === openId);

	if (!pictures) {
		return error ? <ErrorText error={error} /> : <Spinner />;
	}
	const bytes = pictures.reduce((sum, picture) => sum + picture.bytes, 0);

	return (
		<section
			aria-label="Files"
			onDragOver={(e) => {
				if (e.dataTransfer.types.includes("Files")) e.preventDefault();
			}}
			onDrop={(e) => {
				if (e.dataTransfer.files.length === 0) return;
				e.preventDefault();
				uploads.add([...e.dataTransfer.files]);
			}}
		>
			<div className="mb-4 flex flex-wrap items-center gap-3">
				<Button size="lg" onClick={() => fileInput.current?.click()}>
					<ImagePlus /> Add pictures
				</Button>
				<input
					ref={fileInput}
					type="file"
					multiple
					accept={ACCEPT}
					aria-label="Pictures to add"
					hidden
					onChange={(e) => {
						uploads.add([...(e.target.files ?? [])]);
						// So the same files can be chosen again
						e.target.value = "";
					}}
				/>
				<span className="text-sm text-(--sea-ink-soft)">
					{plural(kept.length, "picture")}, {formatBytes(bytes)} on disk
				</span>
				{(trash.length > 0 || showTrash) && (
					<Button
						variant="ghost"
						className="ml-auto"
						onClick={() => setShowTrash(!showTrash)}
						aria-pressed={showTrash}
					>
						<Trash2 />
						{showTrash ? "Back to pictures" : `Trash (${trash.length})`}
					</Button>
				)}
			</div>

			<UploadPanel uploads={uploads} />

			{showTrash ? (
				<Trash pictures={trash} />
			) : (
				<>
					{kept.length > 0 && controls}
					{found.length === 0 && (
						<p className="py-10 text-center text-(--sea-ink-soft)">
							{kept.length === 0
								? "No pictures yet. Add some JPEG, PNG or WebP files, several at once if you like."
								: "No pictures match."}
						</p>
					)}
					<div className={GRID}>
						{found.map((picture) => (
							<button
								key={picture.id}
								type="button"
								onClick={() => setOpenId(picture.id)}
								className={`${PANEL} flex cursor-pointer touch-manipulation flex-col overflow-hidden text-left transition hover:shadow-md focus-visible:outline-2 focus-visible:outline-(--ring)`}
							>
								<Thumb picture={picture} className="aspect-4/3" />
								<div className="p-3">
									<div className="truncate font-bold">{picture.title}</div>
									<Dimensions size={picture} />
									<TagList tags={picture.tags} />
								</div>
							</button>
						))}
					</div>
				</>
			)}
			{opened && (
				<PictureDialog
					key={opened.id}
					picture={opened}
					onClose={() => setOpenId(null)}
					onAddInstead={(file) => {
						uploads.add([file]);
						setOpenId(null);
					}}
				/>
			)}
		</section>
	);
}

function Trash({ pictures }: { pictures: TPicture[] }) {
	const change = useChange();
	const { data: puzzle = [] } = useQuery(collectionsQuery("puzzle"));
	const { data: paint = [] } = useQuery(collectionsQuery("paint"));
	const hasPacks = [...puzzle, ...paint].some(({ packs }) => packs.length > 0);
	const consequence = hasPacks
		? "It can't be undone. Packs that had them lose them."
		: "It can't be undone.";

	return (
		<>
			<ErrorText error={change.error} />
			{pictures.length === 0 && (
				<p className="py-10 text-center">The trash is empty.</p>
			)}
			{pictures.length > 1 && (
				<ConfirmButton
					trigger={
						<Button variant="outline" className="mb-4">
							Empty the trash
						</Button>
					}
					title={`Delete ${plural(pictures.length, "picture")} for good?`}
					description={consequence}
					action="Delete for good"
					onConfirm={() =>
						change.mutate(() => api.deleteForGood(pictures.map(({ id }) => id)))
					}
				/>
			)}
			<div className={GRID}>
				{pictures.map((picture) => (
					<div key={picture.id} className={`${PANEL} overflow-hidden`}>
						<Thumb picture={picture} className="aspect-4/3 opacity-60" />
						<div className="p-3">
							<div className="truncate font-bold">{picture.title}</div>
							<Dimensions size={picture} />
							<div className="mt-2 flex gap-2">
								<Button
									variant="outline"
									size="sm"
									disabled={change.isPending}
									onClick={() =>
										change.mutate(() =>
											api.changePicture(picture.id, { inTrash: false }),
										)
									}
								>
									<RotateCcw /> Put back
								</Button>
								<ConfirmButton
									trigger={
										<Button
											variant="ghost"
											size="icon-sm"
											aria-label={`Delete ${picture.title} for good`}
										>
											<Trash2 />
										</Button>
									}
									title={`Delete “${picture.title}” for good?`}
									description={consequence}
									action="Delete for good"
									onConfirm={() =>
										change.mutate(() => api.deleteForGood([picture.id]))
									}
								/>
							</div>
						</div>
					</div>
				))}
			</div>
		</>
	);
}
