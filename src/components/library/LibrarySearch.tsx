import { Search } from "lucide-react";
import { useId } from "react";

export function LibrarySearch({
	query,
	onChange,
}: {
	query: string;
	onChange: (query: string) => void;
}) {
	const id = useId();
	return (
		<search className="md:order-2 md:ml-auto md:w-72 md:shrink-0">
			<label
				htmlFor={id}
				className="flex h-11 cursor-text items-center gap-2.5 rounded-full border border-(--puzzle-line) bg-(--puzzle-control) px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-(--ring)"
			>
				<Search className="size-4.5 shrink-0" aria-hidden />
				<span className="sr-only">Search packs and pictures</span>
				<input
					id={id}
					type="search"
					value={query}
					onChange={(e) => onChange(e.target.value)}
					placeholder="Search packs and pictures"
					autoComplete="off"
					// iOS zooms the page in on any smaller text
					className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
				/>
			</label>
		</search>
	);
}
