import { RotateCcw, Settings2, X } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "#/components/ui/button";
import { Label } from "#/components/ui/label";
import { Slider } from "#/components/ui/slider";
import { Switch } from "#/components/ui/switch";
import { bodyLabel, type TSolarBody } from "#/lib/solar/bodies";
import { DAYS_PER_SECOND_MAX, type TSolarSettings } from "#/lib/solar/scene";
import { ObjectBrowser } from "./ObjectBrowser";

interface SolarControlsProps {
	settings: TSolarSettings;
	onSettingsChange: (settings: TSolarSettings) => void;
	bodies: TSolarBody[];
	focus: TSolarBody | null;
	onFocus: (body: TSolarBody | null) => void;
	onReset: () => void;
}

const TOGGLES = [
	["showOrbits", "Show orbits"],
	["showAxes", "Show axes"],
	["realisticLighting", "Realistic lighting"],
] as const;

export function SolarControls({
	settings,
	onSettingsChange,
	bodies,
	focus,
	onFocus,
	onReset,
}: SolarControlsProps) {
	const [open, setOpen] = useState(false);
	const [browserOpen, setBrowserOpen] = useState(false);
	const id = useId();
	const set = (patch: Partial<TSolarSettings>) =>
		onSettingsChange({ ...settings, ...patch });

	return (
		<div className="dark pointer-events-none absolute inset-0 text-white">
			<div className="pointer-events-auto absolute top-3 right-3 flex flex-col items-end gap-2">
				<Button
					variant="outline"
					size="sm"
					onClick={() => setOpen((o) => !o)}
					aria-expanded={open}
					aria-controls={`${id}-panel`}
					className="border-white/20 bg-black/60 backdrop-blur"
				>
					{open ? <X /> : <Settings2 />}
					Settings
				</Button>

				{open && (
					<section
						id={`${id}-panel`}
						aria-label="Simulation settings"
						className="flex w-72 max-w-[calc(100vw-1.5rem)] flex-col gap-4 rounded-lg border border-white/15 bg-black/70 p-4 shadow-lg backdrop-blur"
					>
						<div className="flex items-center justify-between">
							<h2 className="m-0 text-sm font-bold">Simulation</h2>
							<Button
								variant="ghost"
								size="icon-sm"
								onClick={onReset}
								aria-label="Reset settings"
								title="Reset"
							>
								<RotateCcw />
							</Button>
						</div>

						<div className="flex flex-col gap-1.5">
							<span className="text-xs text-white/60">Viewing</span>
							<Button
								variant="outline"
								className="justify-between"
								onClick={() => setBrowserOpen(true)}
							>
								<span className="truncate">
									{focus ? bodyLabel(focus) : "Solar system"}
								</span>
								<span className="text-xs text-white/60">Change</span>
							</Button>
						</div>

						<div className="flex flex-col gap-2.5">
							<div className="flex items-baseline justify-between">
								<Label id={`${id}-speed`}>Orbital speed</Label>
								<span className="text-xs tabular-nums text-white/60">
									{settings.daysPerSecond} days/s
								</span>
							</div>
							<Slider
								aria-labelledby={`${id}-speed`}
								min={0}
								max={DAYS_PER_SECOND_MAX}
								step={1}
								value={[settings.daysPerSecond]}
								onValueChange={([daysPerSecond]) => set({ daysPerSecond })}
							/>
						</div>

						<div className="flex flex-col gap-2.5">
							<Label id={`${id}-scale`}>Scale</Label>
							<Slider
								aria-labelledby={`${id}-scale`}
								min={0}
								max={1}
								step={0.01}
								value={[settings.scale]}
								onValueChange={([scale]) => set({ scale })}
							/>
							<div className="flex justify-between text-xs text-white/60">
								<span>Real</span>
								<span>Original</span>
							</div>
						</div>

						{TOGGLES.map(([key, label]) => (
							<div key={key} className="flex items-center justify-between">
								<Label htmlFor={`${id}-${key}`}>{label}</Label>
								<Switch
									id={`${id}-${key}`}
									checked={settings[key]}
									onCheckedChange={(checked) => set({ [key]: checked })}
								/>
							</div>
						))}
					</section>
				)}
			</div>

			<p className="absolute bottom-3 left-3 m-0 text-xs text-white/60">
				{focus ? bodyLabel(focus) : "Solar system"} · drag to orbit, scroll to
				zoom
			</p>

			<ObjectBrowser
				open={browserOpen}
				onOpenChange={setBrowserOpen}
				bodies={bodies}
				focus={focus}
				onFocus={onFocus}
			/>
		</div>
	);
}
