import { useQuery } from "@tanstack/react-query";
import { Crop, ImageUp, Trash2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import { Spinner } from "#/components/ui/spinner";
import {
	ApiError,
	api,
	collectionsQuery,
	tagsQuery,
	useChange,
} from "#/lib/library/api";
import { formatBytes } from "#/lib/library/sizes";
import type { TCollection, TPicture } from "#/types/library";
import {
	APP_NAMES,
	ConfirmButton,
	Dimensions,
	ErrorText,
	plural,
	Thumb,
} from "./parts";
import { TagPicker } from "./TagPicker";
import { TrimEditor } from "./TrimEditor";

const FIELDS = [
	["title", "Title", ""],
	["artist", "Artist", ""],
	["date", "Date", "ca. 1830"],
	["credit", "Credit", "The Metropolitan Museum of Art"],
	["link", "Link to where it's from", "https://"],
] as const;

const packsWith = (collections: TCollection[], pictureId: number) =>
	collections.flatMap(({ app, packs }) =>
		packs
			.filter(({ pictures }) => pictures.some(({ id }) => id === pictureId))
			.map((pack) => ({ id: pack.id, name: pack.name, app })),
	);

export function PictureDialog({
	picture,
	onClose,
	onAddInstead,
}: {
	picture: TPicture;
	onClose: () => void;
	/** For a scan that turns out to have another shape */
	onAddInstead: (file: File) => void;
}) {
	const [details, setDetails] = useState(() => ({
		title: picture.title,
		artist: picture.artist,
		date: picture.date,
		credit: picture.credit,
		link: picture.link,
		tags: picture.tags,
	}));
	const [isTrimming, setIsTrimming] = useState(false);
	const [scan, setScan] = useState<File | null>(null);
	const fileInput = useRef<HTMLInputElement>(null);
	const id = useId();
	const save = useChange();
	const swap = useChange();
	const { data: tags = [] } = useQuery(tagsQuery);
	const { data: puzzle = [] } = useQuery(collectionsQuery("puzzle"));
	const { data: paint = [] } = useQuery(collectionsQuery("paint"));
	const usedIn = packsWith([...puzzle, ...paint], picture.id);
	const isBusy = save.isPending || swap.isPending;
	const isOtherShape =
		swap.error instanceof ApiError && swap.error.code === "other-shape";

	const swapIn = (file: File, allowOtherShape: boolean) => {
		setScan(file);
		swap.mutate(() => api.swapFile(picture.id, file, allowOtherShape));
	};

	return (
		<Dialog
			open
			disablePointerDismissal
			onOpenChange={(open) => !open && onClose()}
		>
			<DialogContent
				focusSelf
				className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl"
			>
				<DialogHeader>
					<DialogTitle>
						{isTrimming ? "Trim the edges" : "Edit picture"}
					</DialogTitle>
					{isTrimming && (
						<DialogDescription>
							Drag the sides in. What's outside is gone for good, and anyone
							doing a puzzle of it has to start over.
						</DialogDescription>
					)}
				</DialogHeader>
				{isTrimming ? (
					<TrimEditor picture={picture} onClose={() => setIsTrimming(false)} />
				) : (
					<form
						onSubmit={(e) => {
							e.preventDefault();
							save.mutate(() => api.changePicture(picture.id, details), {
								onSuccess: onClose,
							});
						}}
					>
						<div className="grid gap-5 sm:grid-cols-2">
							<div>
								<Thumb
									key={picture.smallUrl}
									picture={picture}
									className="h-auto max-h-72 rounded-lg"
								/>
								<div className="mt-2 flex items-start justify-between gap-2">
									<Dimensions size={picture} />
									<span className="text-sm text-(--sea-ink-soft)">
										{formatBytes(picture.bytes)}
									</span>
								</div>
								<div className="mt-3 flex flex-wrap gap-2">
									<Button
										variant="outline"
										size="sm"
										disabled={isBusy}
										onClick={() => setIsTrimming(true)}
										type="button"
									>
										<Crop /> Trim edges
									</Button>
									<Button
										variant="outline"
										size="sm"
										disabled={isBusy}
										onClick={() => fileInput.current?.click()}
										type="button"
									>
										{swap.isPending ? <Spinner /> : <ImageUp />} Swap in a
										better scan
									</Button>
									<input
										ref={fileInput}
										type="file"
										accept="image/jpeg,image/png,image/webp"
										aria-label="Better scan"
										hidden
										onChange={(e) => {
											const file = e.target.files?.[0];
											if (file) swapIn(file, false);
											e.target.value = "";
										}}
									/>
								</div>
								{isOtherShape && scan ? (
									<div role="alert" className="mt-3 text-sm">
										<p className="mt-0 mb-2">
											That scan has a different shape. It may be cropped another
											way, or be another picture. If you swap it, puzzles of it
											start over.
										</p>
										<div className="flex flex-wrap gap-2">
											<Button
												type="button"
												size="sm"
												onClick={() => onAddInstead(scan)}
											>
												Add it as a new picture
											</Button>
											<Button
												type="button"
												size="sm"
												variant="outline"
												onClick={() => swapIn(scan, true)}
											>
												Swap anyway
											</Button>
										</div>
									</div>
								) : (
									<ErrorText error={swap.error} />
								)}
								<p className="mt-3 mb-0 text-sm">
									{usedIn.length === 0
										? "Not in any packs."
										: `In ${usedIn
												.map(({ name, app }) => `${name} (${APP_NAMES[app]})`)
												.join(", ")}`}
								</p>
							</div>
							<div className="flex flex-col gap-3">
								<div className="flex flex-col gap-1.5">
									<Label htmlFor={`${id}-tags`}>Tags</Label>
									<TagPicker
										id={`${id}-tags`}
										value={details.tags}
										onChange={(value) =>
											setDetails({ ...details, tags: value })
										}
										options={tags.map(({ name }) => name)}
										canCreate
										placeholder="Choose a tag, or type a new one"
									/>
								</div>
								{FIELDS.map(([field, label, placeholder]) => (
									<div key={field} className="flex flex-col gap-1.5">
										<Label htmlFor={`${id}-${field}`}>{label}</Label>
										<Input
											id={`${id}-${field}`}
											type={field === "link" ? "url" : "text"}
											placeholder={placeholder}
											required={field === "title"}
											value={details[field]}
											onChange={(e) =>
												setDetails({ ...details, [field]: e.target.value })
											}
										/>
									</div>
								))}
							</div>
						</div>
						<ErrorText error={save.error} />
						<DialogFooter className="mt-5 sm:justify-between">
							<ConfirmButton
								trigger={
									<Button variant="ghost" type="button" disabled={isBusy}>
										<Trash2 /> Move to trash
									</Button>
								}
								title={`Move “${picture.title}” to the trash?`}
								description={
									usedIn.length === 0
										? "It isn't in any packs. You can put it back later."
										: `It disappears from ${plural(usedIn.length, "pack")}: ${usedIn
												.map(({ name }) => name)
												.join(", ")}. Putting it back returns it there.`
								}
								action="Move to trash"
								onConfirm={() =>
									save.mutate(
										() => api.changePicture(picture.id, { inTrash: true }),
										{ onSuccess: onClose },
									)
								}
							/>
							<div className="flex justify-end gap-2">
								<Button variant="outline" type="button" onClick={onClose}>
									Cancel
								</Button>
								<Button type="submit" disabled={isBusy}>
									{save.isPending && <Spinner />} Save
								</Button>
							</div>
						</DialogFooter>
					</form>
				)}
			</DialogContent>
		</Dialog>
	);
}
