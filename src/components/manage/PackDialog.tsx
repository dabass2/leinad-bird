import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, X } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import { Spinner } from "#/components/ui/spinner";
import { api, picturesQuery, useChange } from "#/lib/library/api";
import { formatDimensions } from "#/lib/library/sizes";
import { cn } from "#/lib/utils";
import type {
	TCollection,
	TLibraryApp,
	TLibraryPack,
	TPicture,
} from "#/types/library";
import { usePictureFilter } from "./PictureFilter";
import {
	Dimensions,
	ErrorText,
	GRID,
	PANEL,
	plural,
	SELECT,
	TagList,
	Thumb,
} from "./parts";

/** Makes a pack, or changes one: its name, collection and pictures. */
export function PackDialog({
	app,
	collections,
	collectionId: initialCollectionId,
	pack,
	onClose,
}: {
	app: TLibraryApp;
	collections: TCollection[];
	collectionId: number;
	pack?: TLibraryPack;
	onClose: () => void;
}) {
	const [name, setName] = useState(pack?.name ?? "");
	const [collectionId, setCollectionId] = useState(initialCollectionId);
	const [chosenIds, setChosenIds] = useState(
		() => pack?.pictures.map(({ id }) => id) ?? [],
	);
	const { data: all, error } = useQuery(picturesQuery);
	const pictures = all?.filter((picture) => !picture.inTrash) ?? [];
	const { found, controls } = usePictureFilter(pictures);
	const save = useChange();
	const id = useId();

	const chosen = chosenIds.flatMap(
		(chosenId) => pictures.find((picture) => picture.id === chosenId) ?? [],
	);
	const toggle = (pictureId: number) =>
		setChosenIds((ids) =>
			ids.includes(pictureId)
				? ids.filter((other) => other !== pictureId)
				: [...ids, pictureId],
		);

	const submit = () => {
		const pictureIds = chosen.map((picture) => picture.id);
		save.mutate(
			() =>
				pack
					? api.changePack(pack.id, { name, collectionId, pictureIds })
					: api.addPack(collectionId, name, pictureIds),
			{ onSuccess: onClose },
		);
	};

	return (
		<Dialog
			open
			disablePointerDismissal
			onOpenChange={(open) => !open && onClose()}
		>
			<DialogContent
				focusSelf
				className="flex h-[94dvh] flex-col gap-0 p-0 sm:max-w-4xl"
			>
				<DialogHeader className="px-5 pt-5 pb-3">
					<DialogTitle>{pack ? "Edit pack" : "New pack"}</DialogTitle>
				</DialogHeader>
				<div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
					<div className="mb-4 grid gap-3 sm:grid-cols-2">
						<div className="flex flex-col gap-1.5">
							<Label htmlFor={`${id}-name`}>Name</Label>
							<Input
								id={`${id}-name`}
								value={name}
								maxLength={100}
								onChange={(e) => setName(e.target.value)}
							/>
						</div>
						<div className="flex flex-col gap-1.5">
							<Label htmlFor={`${id}-collection`}>Collection</Label>
							<select
								id={`${id}-collection`}
								className={SELECT}
								value={collectionId}
								onChange={(e) => setCollectionId(Number(e.target.value))}
							>
								{collections.map((collection) => (
									<option key={collection.id} value={collection.id}>
										{collection.name}
									</option>
								))}
							</select>
						</div>
					</div>

					<h3 className="m-0 mb-2 text-sm font-bold">
						In this pack ({chosen.length})
					</h3>
					{chosen.length === 0 ? (
						<p className="mt-0 mb-4 text-sm text-(--sea-ink-soft)">
							Nothing yet. Choose pictures below.
						</p>
					) : (
						<ChosenPictures
							chosen={chosen}
							onReorder={setChosenIds}
							onRemove={toggle}
						/>
					)}

					<h3 className="m-0 mb-2 text-sm font-bold">Your files</h3>
					<ErrorText error={error} />
					{controls}
					{!all && !error && <Spinner />}
					{all && found.length === 0 && (
						<p className="py-6 text-center text-sm">
							{pictures.length === 0
								? "No pictures yet. Add them under Files first."
								: "No pictures match."}
						</p>
					)}
					<div className={GRID}>
						{found.map((picture) => (
							<PictureChoice
								key={picture.id}
								picture={picture}
								app={app}
								isChosen={chosenIds.includes(picture.id)}
								onToggle={() => toggle(picture.id)}
							/>
						))}
					</div>
				</div>
				<DialogFooter className="items-center border-t border-(--line) px-5 py-3 sm:justify-between">
					<div className="text-sm">
						{plural(chosen.length, "picture")} chosen
						<ErrorText error={save.error} />
					</div>
					<div className="flex gap-2">
						<Button variant="outline" onClick={onClose}>
							Cancel
						</Button>
						<Button
							disabled={!all || !name.trim() || save.isPending}
							onClick={submit}
						>
							{save.isPending && <Spinner />}
							{pack ? "Save" : "Create pack"}
						</Button>
					</div>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

function PictureChoice({
	picture,
	app,
	isChosen,
	onToggle,
}: {
	picture: TPicture;
	app: TLibraryApp;
	isChosen: boolean;
	onToggle: () => void;
}) {
	return (
		<button
			type="button"
			aria-pressed={isChosen}
			onClick={onToggle}
			className={cn(
				PANEL,
				"relative flex cursor-pointer touch-manipulation flex-col overflow-hidden text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
				isChosen && "border-primary ring-2 ring-primary",
			)}
		>
			<Thumb picture={picture} className="aspect-4/3" />
			{isChosen && (
				<span className="absolute top-2 right-2 flex size-7 items-center justify-center rounded-full bg-primary text-black shadow">
					<Check className="size-4.5" />
				</span>
			)}
			<div className="w-full p-2.5">
				<Dimensions size={picture} app={app} />
				<div className="mt-1 truncate text-sm">{picture.title}</div>
				<TagList tags={picture.tags} />
			</div>
		</button>
	);
}

function ChosenPictures({
	chosen,
	onReorder,
	onRemove,
}: {
	chosen: TPicture[];
	onReorder: (ids: number[]) => void;
	onRemove: (id: number) => void;
}) {
	const swap = (index: number, by: 1 | -1) => {
		const ids = chosen.map((picture) => picture.id);
		[ids[index], ids[index + by]] = [ids[index + by], ids[index]];
		onReorder(ids);
	};
	return (
		<ol className="m-0 mb-5 flex list-none gap-2 overflow-x-auto p-0 pb-2">
			{chosen.map((picture, index) => (
				<li
					key={picture.id}
					className={`${PANEL} w-36 shrink-0 overflow-hidden`}
				>
					<Thumb picture={picture} className="aspect-4/3" />
					<div className="px-2 pt-1.5">
						<div className="truncate text-xs">{picture.title}</div>
						<div className="text-xs font-bold tabular-nums">
							{formatDimensions(picture)}
						</div>
					</div>
					<div className="flex justify-between">
						<Button
							variant="ghost"
							size="icon"
							aria-label={`Move ${picture.title} earlier`}
							disabled={index === 0}
							onClick={() => swap(index, -1)}
						>
							<ArrowLeft />
						</Button>
						<Button
							variant="ghost"
							size="icon"
							aria-label={`Take out ${picture.title}`}
							onClick={() => onRemove(picture.id)}
						>
							<X />
						</Button>
						<Button
							variant="ghost"
							size="icon"
							aria-label={`Move ${picture.title} later`}
							disabled={index === chosen.length - 1}
							onClick={() => swap(index, 1)}
						>
							<ArrowRight />
						</Button>
					</div>
				</li>
			))}
		</ol>
	);
}
