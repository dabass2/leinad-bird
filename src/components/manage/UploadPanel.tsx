import { useQuery } from "@tanstack/react-query";
import { Upload, X } from "lucide-react";
import { useId } from "react";
import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import { Spinner } from "#/components/ui/spinner";
import { tagsQuery } from "#/lib/library/api";
import { Dimensions, PANEL, plural } from "./parts";
import { TagPicker } from "./TagPicker";
import type { TDraft, TUploads } from "./useUploads";

/** The chosen pictures, to name and tag before they're uploaded. */
export function UploadPanel({ uploads }: { uploads: TUploads }) {
	const { drafts, shared, setShared, progress } = uploads;
	const { data: tags = [] } = useQuery(tagsQuery);
	const id = useId();
	if (drafts.length === 0) return null;

	// Tags made for one of these pictures can be chosen for the others too
	const options = [
		...new Set([
			...tags.map(({ name }) => name),
			...shared.tags,
			...drafts.flatMap((draft) => draft.tags),
		]),
	];
	const isUploading = progress !== null;

	return (
		<div className={`${PANEL} mb-6 p-4 sm:p-5`}>
			<h2 className="m-0 mb-3 text-lg font-bold">
				{plural(drafts.length, "picture")} to upload
			</h2>
			<fieldset disabled={isUploading} className="m-0 min-w-0 border-0 p-0">
				<div className="mb-4 grid gap-3 sm:grid-cols-2">
					<div className="flex flex-col gap-1.5 sm:col-span-2">
						<Label htmlFor={`${id}-tags`}>Tags for all of them</Label>
						<TagPicker
							id={`${id}-tags`}
							value={shared.tags}
							onChange={(value) => setShared({ ...shared, tags: value })}
							options={options}
							canCreate
							disabled={isUploading}
							placeholder="Choose a tag, or type a new one"
						/>
					</div>
					<div className="flex flex-col gap-1.5">
						<Label htmlFor={`${id}-artist`}>Artist, if it's the same</Label>
						<Input
							id={`${id}-artist`}
							value={shared.artist}
							onChange={(e) => setShared({ ...shared, artist: e.target.value })}
						/>
					</div>
					<div className="flex flex-col gap-1.5">
						<Label htmlFor={`${id}-credit`}>Credit</Label>
						<Input
							id={`${id}-credit`}
							placeholder="The Metropolitan Museum of Art"
							value={shared.credit}
							onChange={(e) => setShared({ ...shared, credit: e.target.value })}
						/>
					</div>
				</div>
				<ul className="m-0 list-none divide-y divide-(--line) border-t border-(--line) p-0">
					{drafts.map((draft) => (
						<DraftRow
							key={draft.key}
							draft={draft}
							options={options}
							sharedArtist={shared.artist}
							disabled={isUploading}
							onChange={(values) => uploads.change(draft.key, values)}
							onRemove={() => uploads.remove(draft.key)}
						/>
					))}
				</ul>
			</fieldset>
			<div className="flex flex-wrap items-center gap-3 border-t border-(--line) pt-4">
				<Button size="lg" onClick={uploads.upload} disabled={isUploading}>
					{isUploading ? <Spinner /> : <Upload />}
					{isUploading
						? `Uploading ${Math.min(progress.done + 1, progress.total)} of ${progress.total}`
						: `Upload ${plural(drafts.length, "picture")}`}
				</Button>
				{!isUploading && (
					<Button variant="ghost" onClick={uploads.clear}>
						Cancel
					</Button>
				)}
			</div>
		</div>
	);
}

function DraftRow({
	draft,
	options,
	sharedArtist,
	disabled,
	onChange,
	onRemove,
}: {
	draft: TDraft;
	options: string[];
	sharedArtist: string;
	disabled: boolean;
	onChange: (values: Partial<TDraft>) => void;
	onRemove: () => void;
}) {
	const id = useId();
	return (
		<li className="flex gap-3 py-3 sm:gap-4">
			<div className="w-24 shrink-0 sm:w-36">
				<div className="flex aspect-4/3 items-center justify-center overflow-hidden rounded-lg bg-black/5">
					{draft.status === "uploading" ||
					(!draft.shown && draft.status === "ready") ? (
						<Spinner className="size-5" />
					) : (
						draft.shown && (
							<img
								src={draft.shown.preview}
								alt=""
								className="size-full object-contain"
							/>
						)
					)}
				</div>
				{draft.shown && <Dimensions size={draft.shown} className="mt-1.5" />}
			</div>
			<div className="grid min-w-0 flex-1 grid-cols-1 content-start gap-2 sm:grid-cols-2">
				<Input
					aria-label={`Title of ${draft.file.name}`}
					value={draft.title}
					onChange={(e) => onChange({ title: e.target.value })}
				/>
				<Input
					aria-label={`Artist of ${draft.file.name}`}
					placeholder={sharedArtist || "Artist"}
					value={draft.artist}
					onChange={(e) => onChange({ artist: e.target.value })}
				/>
				<div className="sm:col-span-2">
					<label htmlFor={id} className="sr-only">
						Tags for {draft.file.name}
					</label>
					<TagPicker
						id={id}
						value={draft.tags}
						onChange={(tags) => onChange({ tags })}
						options={options}
						canCreate
						disabled={disabled}
						placeholder="Tags for only this one"
					/>
				</div>
				{draft.error && (
					<p
						role="alert"
						className="m-0 text-sm font-medium text-destructive sm:col-span-2"
					>
						{draft.error}
					</p>
				)}
			</div>
			<Button
				variant="ghost"
				size="icon"
				onClick={onRemove}
				aria-label={`Don't upload ${draft.file.name}`}
			>
				<X />
			</Button>
		</li>
	);
}
