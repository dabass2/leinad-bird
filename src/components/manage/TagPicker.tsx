import { Combobox } from "@base-ui/react/combobox";
import { Check, ChevronDown, Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import { cleanTag } from "#/lib/library/input";

/**
 * A dropdown of tags, several of which can be chosen. With `canCreate`, typing
 * one that isn't there offers to make it.
 */
export function TagPicker({
	id,
	value,
	onChange,
	options,
	canCreate = false,
	disabled = false,
	placeholder,
}: {
	id: string;
	value: string[];
	onChange: (tags: string[]) => void;
	options: string[];
	canCreate?: boolean;
	disabled?: boolean;
	placeholder: string;
}) {
	const anchor = useRef<HTMLDivElement>(null);
	const [typed, setTyped] = useState("");
	const known = [...new Set([...options, ...value])].sort((a, b) =>
		a.localeCompare(b),
	);
	const wanted = cleanTag(typed).slice(0, 40);
	const isNew =
		canCreate &&
		wanted !== "" &&
		!known.some((tag) => tag.toLowerCase() === wanted.toLowerCase());

	return (
		<Combobox.Root
			items={isNew ? [...known, wanted] : known}
			multiple
			autoHighlight
			disabled={disabled}
			value={value}
			onValueChange={(tags) => {
				onChange(tags);
				setTyped("");
			}}
			inputValue={typed}
			onInputValueChange={setTyped}
			// The new tag is cleaned up, so it doesn't always match what's typed
			filter={(tag: string, query: string) =>
				tag.toLowerCase().includes(cleanTag(query).slice(0, 40).toLowerCase())
			}
		>
			<Combobox.Chips
				ref={anchor}
				className="flex min-h-9 w-full flex-wrap items-center gap-1 rounded-md border border-(--lagoon-deep) bg-background py-1 pr-1 pl-1.5 focus-within:ring-[3px] focus-within:ring-ring/50 has-disabled:opacity-50"
			>
				{value.map((tag) => (
					<Combobox.Chip
						key={tag}
						aria-label={tag}
						className="flex items-center gap-0.5 rounded-full bg-(--foam) pl-2.5 text-sm font-medium outline-none focus-within:ring-2 focus-within:ring-ring data-highlighted:ring-2 data-highlighted:ring-ring"
					>
						{tag}
						<Combobox.ChipRemove
							aria-label={`Remove ${tag}`}
							className="flex size-7 items-center justify-center rounded-full opacity-60 hover:opacity-100"
						>
							<X className="size-3.5" />
						</Combobox.ChipRemove>
					</Combobox.Chip>
				))}
				<Combobox.Input
					id={id}
					placeholder={value.length === 0 ? placeholder : ""}
					// 16px on touch screens, or Safari zooms in
					className="h-7 min-w-20 flex-1 bg-transparent px-1 text-base outline-none placeholder:text-muted-foreground md:text-sm"
				/>
				<Combobox.Trigger
					aria-label="Show tags"
					className="flex size-7 items-center justify-center"
				>
					<ChevronDown className="size-4 opacity-60" />
				</Combobox.Trigger>
			</Combobox.Chips>
			<Combobox.Portal>
				<Combobox.Positioner anchor={anchor} sideOffset={4} className="z-50">
					<Combobox.Popup className="max-h-[min(18rem,var(--available-height))] w-(--anchor-width) min-w-52 overflow-y-auto rounded-xl border bg-popover p-1 text-popover-foreground shadow-lg">
						<Combobox.Empty className="px-3 py-2 text-sm text-muted-foreground empty:hidden">
							{canCreate ? "Type to make a new tag" : "No such tag"}
						</Combobox.Empty>
						<Combobox.List>
							{(tag: string) => (
								<Combobox.Item
									key={tag}
									value={tag}
									className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-medium outline-none select-none data-highlighted:bg-accent"
								>
									{isNew && tag === wanted ? (
										<>
											<Plus className="size-4" /> New tag “{tag}”
										</>
									) : (
										<>
											<span className="flex-1">{tag}</span>
											<Combobox.ItemIndicator>
												<Check className="size-4" />
											</Combobox.ItemIndicator>
										</>
									)}
								</Combobox.Item>
							)}
						</Combobox.List>
					</Combobox.Popup>
				</Combobox.Positioner>
			</Combobox.Portal>
		</Combobox.Root>
	);
}
