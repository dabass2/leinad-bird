/** Hue in degrees; saturation and value from 0 to 1. */
export type THsv = { h: number; s: number; v: number };

export function hexToRgb(hex: string): [number, number, number] {
	const n = Number.parseInt(hex.slice(1), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const rgbToHex = (r: number, g: number, b: number) =>
	`#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;

export function hexToHsv(hex: string): THsv {
	const [r, g, b] = hexToRgb(hex).map((c) => c / 255);
	const max = Math.max(r, g, b);
	const delta = max - Math.min(r, g, b);
	let h = 0;
	if (delta > 0) {
		if (max === r) h = ((g - b) / delta) % 6;
		else if (max === g) h = (b - r) / delta + 2;
		else h = (r - g) / delta + 4;
		h *= 60;
		if (h < 0) h += 360;
	}
	return { h, s: max === 0 ? 0 : delta / max, v: max };
}

export function hsvToHex({ h, s, v }: THsv): string {
	const channel = (n: number) => {
		const k = (n + h / 60) % 6;
		return (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255;
	};
	return rgbToHex(channel(5), channel(3), channel(1));
}

/** Accepts "#abc", "abc", "#aabbcc" or "aabbcc"; null for anything else. */
export function parseHex(input: string): string | null {
	const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim());
	if (!match) return null;
	const digits = match[1].toLowerCase();
	return `#${digits.length === 3 ? digits.replace(/./g, "$&$&") : digits}`;
}

export const PALETTES: { name: string; colors: string[] }[] = [
	{
		name: "Classic",
		colors: [
			"#000000",
			"#5b5f63",
			"#a3a8ad",
			"#ffffff",
			"#7a4a2b",
			"#c98a4b",
			"#d7263d",
			"#f46036",
			"#ffb400",
			"#ffe14d",
			"#8ac926",
			"#2e933c",
			"#1b998b",
			"#4cc9f0",
			"#2274a5",
			"#1d3a8a",
			"#7b2cbf",
			"#f15bb5",
		],
	},
	{
		name: "Pastel",
		colors: [
			"#ffadad",
			"#ffc9b5",
			"#ffd6a5",
			"#fdffb6",
			"#e2f0a8",
			"#caffbf",
			"#b5ead7",
			"#9bf6ff",
			"#bde0fe",
			"#a0c4ff",
			"#bdb2ff",
			"#d8bbff",
			"#ffc6ff",
			"#ffc8dd",
			"#fde2e4",
			"#f5ebe0",
			"#e3d5ca",
			"#cfd8dc",
		],
	},
	{
		name: "Earth",
		colors: [
			"#3d2b1f",
			"#5c4033",
			"#7f5539",
			"#9c6644",
			"#b08968",
			"#d4a373",
			"#ddb892",
			"#e6ccb2",
			"#faedcd",
			"#606c38",
			"#7f8f55",
			"#a3b18a",
			"#588157",
			"#3a5a40",
			"#283618",
			"#bc6c25",
			"#9b2226",
			"#6d6875",
		],
	},
	{
		name: "Ocean",
		colors: [
			"#03045e",
			"#023e8a",
			"#0077b6",
			"#0096c7",
			"#00b4d8",
			"#48cae4",
			"#90e0ef",
			"#caf0f8",
			"#0b525b",
			"#1a7a78",
			"#2a9d8f",
			"#80cfa9",
			"#d8f3dc",
			"#f4e4ba",
			"#e9c46a",
			"#f4a261",
			"#ff8a7a",
			"#e76f51",
		],
	},
	{
		name: "Neon",
		colors: [
			"#ff0054",
			"#ff206e",
			"#ff5400",
			"#ff9100",
			"#ffbd00",
			"#fff700",
			"#ccff00",
			"#70ff00",
			"#00ff85",
			"#00ffd5",
			"#00e5ff",
			"#00a2ff",
			"#0051ff",
			"#5a00ff",
			"#9d00ff",
			"#d300ff",
			"#ff00e5",
			"#ff008c",
		],
	},
	{
		name: "Skin and hair",
		colors: [
			"#fbe7d9",
			"#f6d3bd",
			"#f0c1a0",
			"#e3a981",
			"#d19468",
			"#b97a50",
			"#9c5f3a",
			"#7d4829",
			"#5d341f",
			"#3f2417",
			"#1e1512",
			"#4a2f1d",
			"#7b4a24",
			"#a8642a",
			"#d29a4a",
			"#ecc97f",
			"#b5482a",
			"#8f8b88",
		],
	},
];
