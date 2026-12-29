import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ApiError, api, picturesQuery, sessionQuery } from "#/lib/library/api";
import { readPreview, titleFromFile } from "./readDraft";

export interface TDraft {
	key: number;
	file: File;
	title: string;
	artist: string;
	tags: string[];
	/** Missing while the file is being read, and if the browser can't */
	shown?: { width: number; height: number; preview: string };
	status: "ready" | "uploading" | "failed";
	error?: string;
}

/** Added to every picture, next to its own details. */
export interface TShared {
	artist: string;
	credit: string;
	tags: string[];
}

const NOTHING_SHARED: TShared = { artist: "", credit: "", tags: [] };

/** Tags that differ only in capitals are the same tag. */
function mergeTags(...lists: string[][]) {
	const byName = new Map<string, string>();
	for (const tag of lists.flat()) {
		if (!byName.has(tag.toLowerCase())) byName.set(tag.toLowerCase(), tag);
	}
	return [...byName.values()];
}

/** The pictures chosen to upload, until each is in the library. */
export function useUploads() {
	const queryClient = useQueryClient();
	const [drafts, setDrafts] = useState<TDraft[]>([]);
	const [shared, setShared] = useState(NOTHING_SHARED);
	const [progress, setProgress] = useState<{
		done: number;
		total: number;
	} | null>(null);
	const nextKey = useRef(0);
	const reading = useRef(Promise.resolve());

	const change = (key: number, values: Partial<TDraft>) =>
		setDrafts((all) =>
			all.map((draft) => (draft.key === key ? { ...draft, ...values } : draft)),
		);

	const add = (files: File[]) => {
		const added = files.map((file): TDraft => {
			nextKey.current += 1;
			return {
				key: nextKey.current,
				file,
				title: titleFromFile(file.name),
				artist: "",
				tags: [],
				status: "ready",
			};
		});
		setDrafts((all) => [...all, ...added]);
		for (const { key, file } of added) {
			// One by one, as each is opened at full size
			reading.current = reading.current
				.then(() => readPreview(file))
				.then((shown) => change(key, { shown }))
				.catch(() => {
					change(key, {
						status: "failed",
						error: "This browser can't open that file",
					});
				});
		}
	};

	const upload = async () => {
		const waiting = drafts;
		setProgress({ done: 0, total: waiting.length });
		for (const [index, draft] of waiting.entries()) {
			change(draft.key, { status: "uploading", error: undefined });
			try {
				await api.addPicture(draft.file, {
					title: draft.title.trim() || titleFromFile(draft.file.name),
					artist: draft.artist.trim() || shared.artist,
					credit: shared.credit,
					tags: mergeTags(shared.tags, draft.tags),
				});
				setDrafts((all) => all.filter(({ key }) => key !== draft.key));
				queryClient.invalidateQueries({ queryKey: picturesQuery.queryKey });
			} catch (err) {
				change(draft.key, {
					status: "failed",
					error: err instanceof Error ? err.message : "Something went wrong",
				});
				if (err instanceof ApiError && err.status === 401) {
					queryClient.invalidateQueries({ queryKey: sessionQuery.queryKey });
					break;
				}
			}
			setProgress({ done: index + 1, total: waiting.length });
		}
		setProgress(null);
		queryClient.invalidateQueries({ queryKey: ["library"] });
	};

	const clear = () => {
		setDrafts([]);
		setShared(NOTHING_SHARED);
	};

	return {
		drafts,
		shared,
		progress,
		setShared,
		add,
		change,
		remove: (key: number) =>
			setDrafts((all) => all.filter((draft) => draft.key !== key)),
		upload,
		clear,
	};
}

export type TUploads = ReturnType<typeof useUploads>;
