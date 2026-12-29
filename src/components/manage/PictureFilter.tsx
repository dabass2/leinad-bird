import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useId, useState } from "react";
import { Input } from "#/components/ui/input";
import { tagsQuery } from "#/lib/library/api";
import { filterPictures, type TPictureSort } from "#/lib/library/filter";
import type { TPicture } from "#/types/library";
import { SELECT } from "./parts";
import { TagPicker } from "./TagPicker";

/** Finds pictures by words and tags. */
export function usePictureFilter(pictures: TPicture[]) {
	const { data: tags = [] } = useQuery(tagsQuery);
	const [search, setSearch] = useState("");
	const [chosen, setChosen] = useState<string[]>([]);
	const [sort, setSort] = useState<TPictureSort>("newest");
	const id = useId();

	// A tag can go away while it's chosen, along with its last picture
	const names = tags.map(({ name }) => name);
	const active = chosen.filter((tag) => names.includes(tag));

	return {
		found: filterPictures(pictures, { search, tags: active, sort }),
		controls: (
			<div className="mb-4 flex flex-wrap items-start gap-2">
				<div className="relative min-w-48 flex-1">
					<Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 opacity-50" />
					<Input
						type="search"
						aria-label="Search"
						placeholder="Search titles, artists and tags"
						value={search}
						onChange={(e) => setSearch(e.target.value)}
						className="bg-background pl-8"
					/>
				</div>
				<div className="min-w-48 flex-1">
					<label htmlFor={id} className="sr-only">
						Filter by tags
					</label>
					<TagPicker
						id={id}
						value={active}
						onChange={setChosen}
						options={names}
						placeholder="Filter by tags"
					/>
				</div>
				<select
					aria-label="Sort"
					value={sort}
					onChange={(e) => setSort(e.target.value as TPictureSort)}
					className={SELECT}
				>
					<option value="newest">Newest first</option>
					<option value="largest">Largest first</option>
					<option value="title">By title</option>
				</select>
			</div>
		),
	};
}
