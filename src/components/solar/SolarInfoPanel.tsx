import { Crosshair, X } from "lucide-react";
import { Button } from "#/components/ui/button";
import { bodyFacts, bodyLabel, type TSolarBody } from "#/lib/solar/bodies";

interface SolarInfoPanelProps {
	body: TSolarBody;
	byId: Map<string, TSolarBody>;
	/** Whether the camera is already following this body. */
	focused: boolean;
	onFocus: (body: TSolarBody) => void;
	onSelect: (body: TSolarBody | null) => void;
}

/** Facts about the clicked body, docked to the left (bottom on phones). */
export function SolarInfoPanel({
	body,
	byId,
	focused,
	onFocus,
	onSelect,
}: SolarInfoPanelProps) {
	// Each moon's `rel` is its API URL, which ends in its id.
	const moons = (body.moons ?? [])
		.map(({ rel }) => byId.get(rel.slice(rel.lastIndexOf("/") + 1)))
		.filter((moon) => moon !== undefined);
	const parent = body.aroundPlanet ? byId.get(body.aroundPlanet.planet) : null;

	return (
		<aside
			aria-label={`About ${bodyLabel(body)}`}
			className="dark absolute inset-x-3 bottom-3 flex max-h-[50%] flex-col rounded-lg border border-white/15 bg-black/75 text-white shadow-lg backdrop-blur sm:inset-x-auto sm:top-3 sm:bottom-auto sm:left-3 sm:max-h-[calc(100%-3.25rem)] sm:w-80"
		>
			<header className="flex items-start justify-between gap-2 border-b border-white/10 p-4 pb-3">
				<div>
					<h2 className="m-0 text-lg font-bold">{bodyLabel(body)}</h2>
					<p className="m-0 text-xs text-white/60">
						{body.bodyType}
						{body.name && body.name !== bodyLabel(body)
							? ` · ${body.name}`
							: ""}
					</p>
				</div>
				<Button
					variant="ghost"
					size="icon-sm"
					onClick={() => onSelect(null)}
					aria-label="Close"
				>
					<X />
				</Button>
			</header>

			<div className="flex min-h-0 flex-col gap-4 overflow-y-auto p-4">
				<dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
					{bodyFacts(body, byId).map(([label, value]) => (
						<div key={label} className="contents">
							<dt className="text-white/60">{label}</dt>
							<dd className="m-0 tabular-nums">{value}</dd>
						</div>
					))}
				</dl>

				{parent && (
					<p className="m-0 text-sm text-white/70">
						Moon of{" "}
						<button
							type="button"
							className="font-semibold text-white underline-offset-2 hover:underline"
							onClick={() => onSelect(parent)}
						>
							{bodyLabel(parent)}
						</button>
					</p>
				)}

				{moons.length > 0 && (
					<section>
						<h3 className="m-0 mb-1.5 text-xs font-bold tracking-wide text-white/60 uppercase">
							Moons ({moons.length})
						</h3>
						<ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
							{moons.map((moon) => (
								<li key={moon.id} className="m-0">
									<button
										type="button"
										className="rounded-full border border-white/15 px-2 py-0.5 text-xs hover:bg-white/10"
										onClick={() => onSelect(moon)}
									>
										{bodyLabel(moon)}
									</button>
								</li>
							))}
						</ul>
					</section>
				)}
			</div>

			{!focused && (
				<footer className="border-t border-white/10 p-3">
					<Button className="w-full" onClick={() => onFocus(body)}>
						<Crosshair />
						Fly to {bodyLabel(body)}
					</Button>
				</footer>
			)}
		</aside>
	);
}
