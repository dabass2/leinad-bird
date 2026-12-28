import { RequestError } from "./errors";

const MAX_UPLOAD = 150_000_000;

/** Reads an uploaded picture, and the details sent with it as JSON. */
export async function readUpload(request: Request) {
	if (Number(request.headers.get("content-length")) > MAX_UPLOAD) {
		throw new RequestError(413, "Pictures can be up to 150 MB");
	}
	const form = await request.formData().catch(() => null);
	const file = form?.get("file");
	if (!(file instanceof File)) throw new RequestError(400, "No picture sent");
	return {
		file: Buffer.from(await file.arrayBuffer()),
		details: parse(form?.get("details")),
	};
}

function parse(json: unknown): unknown {
	try {
		return typeof json === "string" ? JSON.parse(json) : {};
	} catch {
		throw new RequestError(400, "The details aren't JSON");
	}
}
