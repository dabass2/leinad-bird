import { Check, Pipette } from "lucide-react";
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
import { Switch } from "#/components/ui/switch";
import type { TTray } from "#/lib/puzzle/game";
import { MAX_TRAY_NAME, TRAY_COLORS } from "#/lib/puzzle/trays";
import type { TTrayInfo } from "./TrayLabels";

interface TrayEditorProps {
	/** Closed when there's none */
	tray: TTrayInfo | null;
	onClose: () => void;
	onChange: (
		id: number,
		change: Partial<Pick<TTray, "name" | "color">>,
	) => void;
	onWideChange: (id: number, wide: boolean) => void;
	onLinedUpChange: (id: number, linedUp: boolean) => void;
	onRemove: (id: number) => void;
}

const SWATCH =
	"relative grid aspect-square cursor-pointer place-items-center rounded-full text-black ring-1 ring-black/30 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--ring)";

/** Takes up the rest of the row, so that all of it can be tapped */
const SWITCH_LABEL =
	"min-h-11 min-w-0 flex-1 cursor-pointer pr-3 whitespace-nowrap";

const RAINBOW =
	"conic-gradient(#f28b70, #f2c94c, #8fcf8a, #6fd0c0, #7cc4ee, #b9a2f0, #f2a0c4, #f28b70)";

/** Changes show on the table right away, so there's nothing to save. */
export function TrayEditor({
	tray,
	onClose,
	onChange,
	onWideChange,
	onLinedUpChange,
	onRemove,
}: TrayEditorProps) {
	const isCustom =
		tray !== null &&
		!TRAY_COLORS.some(({ hex }) => hex === tray.color.toLowerCase());
	return (
		<Dialog open={tray !== null} onOpenChange={(open) => !open && onClose()}>
			{tray && (
				<DialogContent
					// Columns that go by the space there is, never by the text in them
					className="grid-cols-1 sm:max-w-sm"
					// Focusing the name would bring up the keyboard on touch screens
					onOpenAutoFocus={(e) => e.preventDefault()}
				>
					<DialogHeader>
						<DialogTitle>Edit tray</DialogTitle>
						<DialogDescription>
							Pieces in a tray stay put when you gather the rest.
						</DialogDescription>
					</DialogHeader>
					<form
						className="grid grid-cols-1 gap-4"
						onSubmit={(e) => {
							e.preventDefault();
							onClose();
						}}
					>
						<div className="grid gap-2">
							<Label htmlFor="tray-name">Name</Label>
							<Input
								id="tray-name"
								value={tray.name}
								maxLength={MAX_TRAY_NAME}
								autoComplete="off"
								placeholder="Sky, edges, red roofs…"
								onChange={(e) => onChange(tray.id, { name: e.target.value })}
								// iOS zooms the page in on anything smaller
								className="h-11 md:text-base"
							/>
						</div>
						<fieldset className="grid gap-2">
							<legend className="mb-2 text-sm font-medium">Color</legend>
							<div className="grid grid-cols-8 gap-1.5">
								{TRAY_COLORS.map(({ name, hex }) => {
									const isChosen = tray.color.toLowerCase() === hex;
									return (
										<label
											key={name}
											style={{ background: hex }}
											className={SWATCH}
										>
											<input
												type="radio"
												name="tray-color"
												aria-label={name}
												checked={isChosen}
												onChange={() => onChange(tray.id, { color: hex })}
												className="absolute inset-0 cursor-pointer opacity-0"
											/>
											{isChosen && <Check className="size-4" aria-hidden />}
										</label>
									);
								})}
								<label
									title="Pick any color"
									style={{ background: isCustom ? tray.color : RAINBOW }}
									className={SWATCH}
								>
									<input
										type="color"
										aria-label="Pick any color"
										value={tray.color}
										onChange={(e) =>
											onChange(tray.id, { color: e.target.value })
										}
										className="absolute inset-0 size-full cursor-pointer opacity-0"
									/>
									{isCustom ? (
										<Check className="size-4" aria-hidden />
									) : (
										<Pipette className="size-4" aria-hidden />
									)}
								</label>
							</div>
						</fieldset>
						<div className="flex items-center">
							<Label htmlFor="tray-lined-up" className={SWITCH_LABEL}>
								Line pieces up
							</Label>
							<Switch
								id="tray-lined-up"
								checked={tray.linedUp}
								onCheckedChange={(linedUp) => onLinedUpChange(tray.id, linedUp)}
							/>
						</div>
						<div className="flex items-center">
							<Label htmlFor="tray-wide" className={SWITCH_LABEL}>
								Double width
							</Label>
							<Switch
								id="tray-wide"
								checked={tray.wide}
								onCheckedChange={(wide) => onWideChange(tray.id, wide)}
							/>
						</div>
						{tray.count > 0 && (
							<p className="m-0 text-xs text-muted-foreground">
								Its pieces stay on the table if you remove it.
							</p>
						)}
						<DialogFooter className="flex-row justify-between sm:justify-between">
							<Button
								type="button"
								variant="outline"
								className="h-11"
								onClick={() => onRemove(tray.id)}
							>
								Remove tray
							</Button>
							<Button type="submit" className="h-11">
								Done
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			)}
		</Dialog>
	);
}
