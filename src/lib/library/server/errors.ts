/** Something wrong with a request, with a message for the person who made it. */
export class RequestError extends Error {
	constructor(
		readonly status: number,
		message: string,
		/** For the page to tell errors apart */
		readonly code?: string,
	) {
		super(message);
	}
}
