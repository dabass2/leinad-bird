import { Orbit, Search } from "lucide-react";
import { useState } from "react";
import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import { Input } from "#/components/ui/input";
import {
	bodyFacts,
	bodyLabel,
	groupBodies,
	type TSolarBody,
} from "#/lib/solar/bodies";
import { cn } from "#/lib/utils";

interface ObjectBrowserProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	bodies: TSolarBody[];
	focus: TSolarBody | null;
	onFocus: (body: TSolarBody | null) => void;
}

export function ObjectBrowser({
	open,
	onOpenChange,
	bodies,
	focus,
	onFocus,
}: ObjectBrowserProps) {
	const [query, setQuery] = useState("");
	const [selected, setSelected] = useState<TSolarBody | null>(focus);

	const byId = new Map(bodies.map((b) => [b.id, b]));
	const q = query.trim().toLowerCase();
	const matches = q
		? bodies.filter(
				(b) =>
					bodyLabel(b).toLowerCase().includes(q) ||
					b.name.toLowerCase().includes(q) ||
					b.id.includes(q),
			)
		: bodies;
	const groups = groupBodies(matches);

	const view = (body: TSolarBody | null) => {
		onFocus(body);
		onOpenChange(false);
	};

	const parentName = (body: TSolarBody) => {
		const id = body.aroundPlanet?.planet;
		if (!id) return null;
		const parent = byId.get(id);
		return parent ? bodyLabel(parent) : id;
	};

	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (next) setSelected(focus);
				onOpenChange(next);
			}}
		>
			<DialogContent className="dark flex h-[min(44rem,calc(100dvh-2rem))] flex-col gap-3 border-white/15 bg-neutral-950 text-white sm:max-w-4xl">
				<DialogHeader>
					<DialogTitle>Objects</DialogTitle>
					<DialogDescription>
						{bodies.length} bodies from the Solar System OpenData API.
					</DialogDescription>
				</DialogHeader>

				<div className="relative">
					<Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-white/50" />
					<Input
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						placeholder="Search by name"
						aria-label="Search objects"
						className="pl-8"
					/>
				</div>

				<div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_minmax(0,auto)] gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] sm:grid-rows-1">
					<nav
						aria-label="Objects"
						className="min-h-0 overflow-y-auto rounded-md border border-white/10 p-1"
					>
						<button
							type="button"
							onClick={() => setSelected(null)}
							onDoubleClick={() => view(null)}
							className={cn(
								"flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm font-semibold hover:bg-white/10",
								selected === null && "bg-white/15",
							)}
						>
							<Orbit className="size-4" /> Whole solar system
						</button>
						{groups.map((group) => (
							<details
								key={group.title}
								open={q ? true : group.title === "Planets"}
								className="group"
							>
								<summary className="cursor-pointer list-none rounded px-2 py-1.5 text-xs font-bold tracking-wide text-white/60 uppercase select-none hover:bg-white/5 [&::-webkit-details-marker]:hidden">
									<span className="mr-1 inline-block transition group-open:rotate-90">
										›
									</span>
									{group.title}{" "}
									<span className="font-normal">({group.bodies.length})</span>
								</summary>
								<ul className="m-0 list-none p-0 pl-3">
									{group.bodies.map((body) => (
										<li key={body.id} className="m-0">
											<button
												type="button"
												onClick={() => setSelected(body)}
												onDoubleClick={() => view(body)}
												className={cn(
													"flex w-full items-baseline justify-between gap-2 rounded px-2 py-1 text-left text-sm hover:bg-white/10",
													selected?.id === body.id && "bg-white/15",
												)}
											>
												<span>{bodyLabel(body)}</span>
												{parentName(body) && (
													<span className="shrink-0 text-xs text-white/50">
														{parentName(body)}
													</span>
												)}
											</button>
										</li>
									))}
								</ul>
							</details>
						))}
						{groups.length === 0 && (
							<p className="px-2 py-4 text-sm text-white/60">
								Nothing matches “{query}”.
							</p>
						)}
					</nav>

					<section className="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-md border border-white/10 p-3 max-sm:max-h-[40dvh]">
						<h3 className="m-0 text-lg font-bold">
							{selected ? bodyLabel(selected) : "Whole solar system"}
						</h3>
						{selected ? (
							<dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
								{bodyFacts(selected, byId).map(([label, value]) => (
									<div key={label} className="contents">
										<dt className="text-white/60">{label}</dt>
										<dd className="m-0 tabular-nums">{value}</dd>
									</div>
								))}
							</dl>
						) : (
							<p className="m-0 text-sm text-white/70">
								The sun and the eight planets. Pick any object on the left to
								see its data or view it on its own.
							</p>
						)}
						<Button
							className="mt-auto self-start"
							onClick={() => view(selected)}
						>
							View in simulation
						</Button>
					</section>
				</div>
			</DialogContent>
		</Dialog>
	);
}
