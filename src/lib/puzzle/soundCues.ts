/** Something that happens on the board and has a sound */
export type TSoundCue =
	| "take"
	| "lift"
	| "slide"
	| "drop"
	| "join"
	| "place"
	| "gather"
	| "finish";

export type TSoundStyle = "playful" | "realistic";

/**
 * Where each sound sits in its style's file, as [start, length] in seconds with
 * one entry per variation. Generated along with the files in src/assets/puzzle/sounds.
 */
export const SOUND_CUES: Record<
	TSoundStyle,
	Record<TSoundCue, [start: number, length: number][]>
> = {
	playful: {
		take: [
			[0.0, 0.105],
			[0.155, 0.105],
			[0.31, 0.105],
			[0.465, 0.105],
		],
		lift: [
			[0.62, 0.08],
			[0.75, 0.08],
			[0.88, 0.08],
			[1.01, 0.08],
		],
		drop: [
			[1.14, 0.11],
			[1.3, 0.11],
			[1.46, 0.11],
			[1.62, 0.11],
			[1.78, 0.11],
		],
		join: [
			[1.94, 0.575],
			[2.565, 0.575],
			[3.19, 0.575],
			[3.815, 0.575],
			[4.44, 0.575],
			[5.065, 0.575],
			[5.69, 0.575],
			[6.315, 0.575],
		],
		place: [
			[6.94, 0.84],
			[7.83, 0.84],
			[8.72, 0.84],
			[9.61, 0.84],
			[10.5, 0.84],
			[11.39, 0.84],
			[12.28, 0.84],
			[13.17, 0.84],
		],
		gather: [[14.06, 0.88584]],
		slide: [[14.99584, 1.6]],
		finish: [[16.64584, 2.12]],
	},
	realistic: {
		take: [
			[0.0, 0.12],
			[0.17, 0.12],
			[0.34, 0.12003],
			[0.51003, 0.12],
		],
		lift: [
			[0.68003, 0.06],
			[0.79003, 0.06],
			[0.90003, 0.06],
			[1.01003, 0.06],
		],
		drop: [
			[1.12003, 0.07647],
			[1.2465, 0.0765],
			[1.373, 0.0765],
			[1.4995, 0.07647],
			[1.62597, 0.07356],
		],
		join: [
			[1.74953, 0.10216],
			[1.90169, 0.10384],
			[2.05553, 0.10884],
			[2.21437, 0.11253],
			[2.37691, 0.1185],
		],
		place: [
			[2.54541, 0.12166],
			[2.71706, 0.1255],
			[2.89256, 0.12566],
			[3.06822, 0.13241],
			[3.25062, 0.12791],
		],
		gather: [
			[3.42853, 0.83503],
			[4.31356, 0.775],
		],
		finish: [[5.13856, 3.7]],
		slide: [[10.53975, 1.6]],
	},
};
