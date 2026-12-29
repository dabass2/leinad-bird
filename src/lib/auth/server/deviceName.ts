const BROWSERS: [RegExp, string][] = [
	[/Edg/, "Edge"],
	[/Firefox|FxiOS/, "Firefox"],
	[/Chrome|CriOS/, "Chrome"],
	[/Safari/, "Safari"],
];
const SYSTEMS: [RegExp, string][] = [
	[/iPhone/, "iPhone"],
	[/iPad/, "iPad"],
	[/Android/, "Android"],
	[/Windows/, "Windows"],
	// iPads say they're Macs
	[/Macintosh/, "Mac or iPad"],
	[/Linux/, "Linux"],
];

/** Such as "Safari on iPhone", from what the browser says about itself. */
export function deviceName(userAgent: string | null | undefined) {
	const find = (list: [RegExp, string][]) =>
		list.find(([pattern]) => pattern.test(userAgent ?? ""))?.[1];
	return `${find(BROWSERS) ?? "Browser"} on ${find(SYSTEMS) ?? "unknown device"}`;
}
