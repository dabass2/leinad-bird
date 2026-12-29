import {
	queryOptions,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";
import type {
	TCollection,
	TDevices,
	TLibraryApp,
	TManageSession,
	TPicture,
	TTag,
} from "#/types/library";
import type { TPictureChange, TPictureInput, TTrim } from "./input";

export class ApiError extends Error {
	constructor(
		readonly status: number,
		message: string,
		readonly code?: string,
	) {
		super(message);
	}
}

async function request<T>(method: string, path: string, body?: unknown) {
	const isForm = body instanceof FormData;
	const response = await fetch(`/api/${path}`, {
		method,
		body: isForm || body === undefined ? body : JSON.stringify(body),
		headers:
			isForm || body === undefined
				? undefined
				: { "Content-Type": "application/json" },
	}).catch(() => {
		throw new ApiError(0, "Couldn't reach the server");
	});
	const result = await response.json().catch(() => null);
	if (!response.ok) {
		throw new ApiError(
			response.status,
			result?.error ?? `The server answered with an error (${response.status})`,
			result?.code,
		);
	}
	return result as T;
}

function uploadForm(file: File, details?: TPictureInput) {
	const form = new FormData();
	form.set("file", file);
	if (details) form.set("details", JSON.stringify(details));
	return form;
}

export const api = {
	signIn: (password: string) => request("POST", "session", { password }),
	signOut: () => request("DELETE", "session"),
	removeDevice: (kind: "passkey" | "session", id: string) =>
		request("DELETE", "devices", { kind, id }),

	addPicture: (file: File, details: TPictureInput) =>
		request<TPicture>("POST", "pictures", uploadForm(file, details)),
	changePicture: (id: number, change: TPictureChange) =>
		request<TPicture>("PATCH", `pictures/${id}`, change),
	swapFile: (id: number, file: File, allowOtherShape: boolean) =>
		request<TPicture>(
			"PUT",
			`pictures/${id}/file${allowOtherShape ? "?other-shape" : ""}`,
			uploadForm(file),
		),
	trimPicture: (id: number, trim: TTrim) =>
		request<TPicture>("POST", `pictures/${id}/trim`, trim),
	deleteForGood: (ids: number[]) => request("DELETE", "pictures", { ids }),

	addCollection: (app: TLibraryApp, name: string) =>
		request("POST", "collections", { app, name }),
	changeCollection: (id: number, change: { name?: string; hidden?: boolean }) =>
		request("PATCH", `collections/${id}`, change),
	deleteCollection: (id: number) => request("DELETE", `collections/${id}`),
	copyCollection: (id: number, app: TLibraryApp) =>
		request("POST", `collections/${id}/copy`, { app }),
	orderCollections: (app: TLibraryApp, ids: number[]) =>
		request("PATCH", "collections", { app, ids }),

	addPack: (collectionId: number, name: string, pictureIds: number[]) =>
		request("POST", "packs", { collectionId, name, pictureIds }),
	changePack: (
		id: number,
		change: {
			name?: string;
			hidden?: boolean;
			collectionId?: number;
			pictureIds?: number[];
		},
	) => request("PATCH", `packs/${id}`, change),
	deletePack: (id: number) => request("DELETE", `packs/${id}`),
	orderPacks: (collectionId: number, ids: number[]) =>
		request("PATCH", "packs", { collectionId, ids }),
};

const LIBRARY = "library";

export const sessionQuery = queryOptions({
	queryKey: [LIBRARY, "session"],
	queryFn: () => request<TManageSession>("GET", "session"),
});
export const devicesQuery = queryOptions({
	queryKey: [LIBRARY, "devices"],
	queryFn: () => request<TDevices>("GET", "devices"),
});
export const picturesQuery = queryOptions({
	queryKey: [LIBRARY, "pictures"],
	queryFn: () => request<TPicture[]>("GET", "pictures"),
});
export const tagsQuery = queryOptions({
	queryKey: [LIBRARY, "tags"],
	queryFn: () => request<TTag[]>("GET", "tags"),
});
/** For the owner, with the hidden ones. */
export const collectionsQuery = (app: TLibraryApp) =>
	queryOptions({
		queryKey: [LIBRARY, "collections", app],
		queryFn: () =>
			request<TCollection[]>("GET", `collections?app=${app}&hidden`),
	});

/** Only what visitors get to see. */
export const shownCollectionsQuery = (app: TLibraryApp) =>
	queryOptions({
		queryKey: [LIBRARY, "shown", app],
		queryFn: () => request<TCollection[]>("GET", `collections?app=${app}`),
	});

/**
 * Runs a call that changes something, then loads everything again, as most
 * changes show up in several places. A failed one does too: the sign-in may
 * have run out.
 */
export function useChange() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (change: () => Promise<unknown>) => change(),
		onSettled: () => queryClient.invalidateQueries({ queryKey: [LIBRARY] }),
	});
}
