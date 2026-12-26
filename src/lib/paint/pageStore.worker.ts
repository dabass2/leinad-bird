import { handleRequest, type TStoreRequest } from "./pageStore";

export type TStoreMessage = { key: number; request: TStoreRequest };
export type TStoreReply = { key: number; result?: unknown; error?: string };

self.onmessage = async ({ data }: MessageEvent<TStoreMessage>) => {
	const { key, request } = data;
	let reply: TStoreReply;
	try {
		reply = { key, result: await handleRequest(request) };
	} catch (err) {
		reply = { key, error: String(err) };
	}
	self.postMessage(reply);
};
