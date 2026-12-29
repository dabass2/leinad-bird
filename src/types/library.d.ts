/** Each app has its own collections. */
export type TLibraryApp = "puzzle" | "paint";

export interface TPictureDetails {
	title: string;
	artist: string;
	/** As written, such as "ca. 1830-32" */
	date: string;
	credit: string;
	/** The page the picture came from */
	link: string;
}

/**
 * What browsers save a puzzle's progress under, and the size it's cut at.
 * Both stay the same for as long as the picture keeps its shape.
 */
export interface TPuzzleIdentity {
	id: string;
	width: number;
	height: number;
}

export interface TPicture extends TPictureDetails {
	id: number;
	/** Pixels of the full copy */
	width: number;
	height: number;
	tags: string[];
	/** Bytes of both copies together */
	bytes: number;
	inTrash: boolean;
	puzzle: TPuzzleIdentity;
	smallUrl: string;
	fullUrl: string;
}

export interface TLibraryPack {
	id: number;
	name: string;
	hidden: boolean;
	pictures: TPicture[];
}

export interface TCollection {
	id: number;
	app: TLibraryApp;
	name: string;
	hidden: boolean;
	packs: TLibraryPack[];
}

export interface TTag {
	name: string;
	/** Pictures with it, the ones in the trash too */
	count: number;
}

export interface TManageSession {
	signedIn: boolean;
	/** Whether the server has a password to check against */
	hasPassword: boolean;
	/** Whether a passkey was ever added, on any device */
	hasPasskey: boolean;
}

export interface TDevice {
	id: string;
	/** Such as "Safari on iPhone" */
	name: string;
	createdAt: number;
}

export interface TDevices {
	passkeys: TDevice[];
	/** Where the owner is signed in */
	sessions: (TDevice & { isCurrent: boolean })[];
}
