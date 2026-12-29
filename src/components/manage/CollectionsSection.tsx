import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
	ArrowDown,
	ArrowUp,
	Copy,
	Ellipsis,
	Pencil,
	Plus,
	Trash2,
} from "lucide-react";
import { useState } from "react";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "#/components/ui/alert-dialog";
import { Button } from "#/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu";
import { Spinner } from "#/components/ui/spinner";
import { Switch } from "#/components/ui/switch";
import { api, collectionsQuery, useChange } from "#/lib/library/api";
import { cn } from "#/lib/utils";
import type { TCollection, TLibraryApp, TLibraryPack } from "#/types/library";
import { NameDialog } from "./NameDialog";
import { PackDialog } from "./PackDialog";
import { APP_NAMES, ErrorText, PANEL, plural } from "./parts";

const APPS: TLibraryApp[] = ["puzzle", "paint"];
const otherApp = (app: TLibraryApp) => (app === "puzzle" ? "paint" : "puzzle");

/** The ids with the one at `index` moved by one, up or down. */
function moved(items: { id: number }[], index: number, by: 1 | -1) {
	const ids = items.map(({ id }) => id);
	[ids[index], ids[index + by]] = [ids[index + by], ids[index]];
	return ids;
}

type TOpen =
	| { kind: "new" }
	| { kind: "rename"; collection: TCollection }
	| { kind: "delete"; collection: TCollection }
	| { kind: "pack"; collectionId: number; pack?: TLibraryPack }
	| { kind: "delete-pack"; pack: TLibraryPack };

export function CollectionsSection({ app }: { app: TLibraryApp }) {
	const { data: collections, error } = useQuery(collectionsQuery(app));
	const [open, setOpen] = useState<TOpen | null>(null);
	const [copied, setCopied] = useState("");
	const change = useChange();
	const close = () => setOpen(null);

	return (
		<section aria-label="Collections">
			<div className="mb-4 flex flex-wrap items-center justify-between gap-3">
				<nav
					aria-label="App"
					className="flex rounded-lg border border-(--line) p-1"
				>
					{APPS.map((name) => (
						<Link
							key={name}
							to="/manage"
							search={{ section: "collections", app: name }}
							aria-current={name === app ? "page" : undefined}
							className={cn(
								"rounded-md px-3 py-1.5 text-sm font-bold text-(--sea-ink)! no-underline",
								name === app && "bg-(--foam)",
							)}
						>
							{APP_NAMES[name]}
						</Link>
					))}
				</nav>
				<Button onClick={() => setOpen({ kind: "new" })}>
					<Plus /> New collection
				</Button>
			</div>

			<ErrorText error={error ?? change.error} />
			<output className="block text-sm not-empty:mb-3">{copied}</output>
			{!collections && !error && <Spinner />}
			{collections?.length === 0 && (
				<p className="mx-auto max-w-md py-10 text-center text-(--sea-ink-soft)">
					No collections for {APP_NAMES[app].toLowerCase()} yet. A collection
					holds packs, and a pack holds pictures from your files.
				</p>
			)}
			<div className="flex flex-col gap-5">
				{collections?.map((collection, index) => (
					<CollectionCard
						key={collection.id}
						collection={collection}
						isFirst={index === 0}
						isLast={index === collections.length - 1}
						isBusy={change.isPending}
						onChange={change.mutate}
						onMove={(by) =>
							change.mutate(() =>
								api.orderCollections(app, moved(collections, index, by)),
							)
						}
						onCopy={() =>
							change.mutate(
								() => api.copyCollection(collection.id, otherApp(app)),
								{
									onSuccess: () =>
										setCopied(
											`Copied “${collection.name}” to ${APP_NAMES[otherApp(app)]}, hidden for now.`,
										),
								},
							)
						}
						onOpen={setOpen}
					/>
				))}
			</div>

			{open?.kind === "new" && (
				<NameDialog
					title="New collection"
					action="Create"
					onSave={(name) => api.addCollection(app, name)}
					onClose={close}
				/>
			)}
			{open?.kind === "rename" && (
				<NameDialog
					title="Rename collection"
					action="Save"
					initial={open.collection.name}
					onSave={(name) => api.changeCollection(open.collection.id, { name })}
					onClose={close}
				/>
			)}
			{open?.kind === "pack" && collections && (
				<PackDialog
					app={app}
					collections={collections}
					collectionId={open.collectionId}
					pack={open.pack}
					onClose={close}
				/>
			)}
			{open?.kind === "delete" && (
				<ConfirmDelete
					name={open.collection.name}
					description={`${
						open.collection.packs.length === 0
							? "It has no packs."
							: `Its ${plural(open.collection.packs.length, "pack")} ${open.collection.packs.length === 1 ? "goes" : "go"} with it.`
					} The pictures stay in your files.`}
					onConfirm={() =>
						change.mutate(() => api.deleteCollection(open.collection.id))
					}
					onClose={close}
				/>
			)}
			{open?.kind === "delete-pack" && (
				<ConfirmDelete
					name={open.pack.name}
					description={
						open.pack.pictures.length === 0
							? "The pack is empty."
							: `Its ${plural(open.pack.pictures.length, "picture")} ${open.pack.pictures.length === 1 ? "stays" : "stay"} in your files.`
					}
					onConfirm={() => change.mutate(() => api.deletePack(open.pack.id))}
					onClose={close}
				/>
			)}
		</section>
	);
}

function CollectionCard({
	collection,
	isFirst,
	isLast,
	isBusy,
	onChange,
	onMove,
	onCopy,
	onOpen,
}: {
	collection: TCollection;
	isFirst: boolean;
	isLast: boolean;
	isBusy: boolean;
	onChange: (change: () => Promise<unknown>) => void;
	onMove: (by: 1 | -1) => void;
	onCopy: () => void;
	onOpen: (open: TOpen) => void;
}) {
	const { id, app, name, hidden, packs } = collection;
	return (
		<article className={PANEL}>
			<header className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 pr-2 pl-4">
				<h2 className="m-0 min-w-0 flex-1 text-xl font-extrabold tracking-tight">
					{name}
				</h2>
				<ShownSwitch
					name={name}
					hidden={hidden}
					disabled={isBusy}
					onChange={(value) =>
						onChange(() => api.changeCollection(id, { hidden: value }))
					}
				/>
				<div className="flex">
					<MoveButtons
						name={name}
						isFirst={isFirst}
						isLast={isLast}
						isBusy={isBusy}
						onMove={onMove}
					/>
					<DropdownMenu>
						<DropdownMenuTrigger asChild>
							<Button
								variant="ghost"
								size="icon"
								aria-label={`More for ${name}`}
							>
								<Ellipsis />
							</Button>
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end">
							<DropdownMenuItem
								onSelect={() => onOpen({ kind: "rename", collection })}
							>
								<Pencil /> Rename
							</DropdownMenuItem>
							<DropdownMenuItem onSelect={onCopy}>
								<Copy /> Copy to {APP_NAMES[otherApp(app)]}
							</DropdownMenuItem>
							<DropdownMenuSeparator />
							<DropdownMenuItem
								onSelect={() => onOpen({ kind: "delete", collection })}
							>
								<Trash2 /> Delete
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				</div>
			</header>
			<ul className="m-0 list-none p-0">
				{packs.map((pack, index) => (
					<li
						key={pack.id}
						className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-(--line) py-2 pr-2 pl-4"
					>
						<button
							type="button"
							onClick={() =>
								onOpen({ kind: "pack", collectionId: collection.id, pack })
							}
							className="flex min-w-52 flex-1 cursor-pointer touch-manipulation items-center gap-3 rounded-md bg-transparent text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
						>
							<PackCover pack={pack} />
							<span className="min-w-0">
								<span className="block font-bold">{pack.name}</span>
								<span className="text-sm text-(--sea-ink-soft)">
									{plural(pack.pictures.length, "picture")}
								</span>
							</span>
						</button>
						<ShownSwitch
							name={pack.name}
							hidden={pack.hidden}
							disabled={isBusy}
							onChange={(value) =>
								onChange(() => api.changePack(pack.id, { hidden: value }))
							}
						/>
						<div className="flex">
							<MoveButtons
								name={pack.name}
								isFirst={index === 0}
								isLast={index === packs.length - 1}
								isBusy={isBusy}
								onMove={(by) =>
									onChange(() =>
										api.orderPacks(collection.id, moved(packs, index, by)),
									)
								}
							/>
							<Button
								variant="ghost"
								size="icon"
								aria-label={`Delete ${pack.name}`}
								onClick={() => onOpen({ kind: "delete-pack", pack })}
							>
								<Trash2 />
							</Button>
						</div>
					</li>
				))}
			</ul>
			<div className="border-t border-(--line) p-2">
				<Button
					variant="ghost"
					onClick={() => onOpen({ kind: "pack", collectionId: collection.id })}
				>
					<Plus /> New pack
				</Button>
			</div>
		</article>
	);
}

/** The first three pictures side by side. */
function PackCover({ pack }: { pack: TLibraryPack }) {
	return (
		<span className="grid h-14 w-28 shrink-0 grid-cols-3 gap-0.5 overflow-hidden rounded-md bg-black/5">
			{pack.pictures.slice(0, 3).map((picture) => (
				<img
					key={picture.id}
					src={picture.smallUrl}
					alt=""
					loading="lazy"
					className="size-full object-cover"
				/>
			))}
		</span>
	);
}

function ShownSwitch({
	name,
	hidden,
	disabled,
	onChange,
}: {
	name: string;
	hidden: boolean;
	disabled: boolean;
	onChange: (hidden: boolean) => void;
}) {
	return (
		<div className="flex items-center gap-2 text-sm">
			<span aria-hidden className="w-14 text-right">
				{hidden ? "Hidden" : "Shown"}
			</span>
			<Switch
				aria-label={`Show ${name}`}
				checked={!hidden}
				disabled={disabled}
				onCheckedChange={(checked) => onChange(!checked)}
			/>
		</div>
	);
}

function MoveButtons({
	name,
	isFirst,
	isLast,
	isBusy,
	onMove,
}: {
	name: string;
	isFirst: boolean;
	isLast: boolean;
	isBusy: boolean;
	onMove: (by: 1 | -1) => void;
}) {
	return (
		<>
			<Button
				variant="ghost"
				size="icon"
				aria-label={`Move ${name} up`}
				disabled={isFirst || isBusy}
				onClick={() => onMove(-1)}
			>
				<ArrowUp />
			</Button>
			<Button
				variant="ghost"
				size="icon"
				aria-label={`Move ${name} down`}
				disabled={isLast || isBusy}
				onClick={() => onMove(1)}
			>
				<ArrowDown />
			</Button>
		</>
	);
}

function ConfirmDelete({
	name,
	description,
	onConfirm,
	onClose,
}: {
	name: string;
	description: string;
	onConfirm: () => void;
	onClose: () => void;
}) {
	return (
		<AlertDialog open onOpenChange={(open) => !open && onClose()}>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>Delete “{name}”?</AlertDialogTitle>
					<AlertDialogDescription>{description}</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>Cancel</AlertDialogCancel>
					<AlertDialogAction variant="destructive" onClick={onConfirm}>
						Delete
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
