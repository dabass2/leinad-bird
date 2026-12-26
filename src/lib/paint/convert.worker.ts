import { convertToNumbers, type TConvertOptions } from "./convert";

export type TConvertRequest = {
	rgba: Uint8ClampedArray;
	width: number;
	height: number;
	options: TConvertOptions;
};

self.onmessage = ({ data }: MessageEvent<TConvertRequest>) => {
	const { rgba, width, height, options } = data;
	self.postMessage(convertToNumbers(rgba, width, height, options));
};
