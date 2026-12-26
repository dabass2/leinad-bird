import { expect, it } from "vitest";
import { PACKS } from "#/lib/pictures/library";
import { countFinished } from "./sizes";

it("counts a picture once, however many sizes were finished", () => {
	const [pack] = PACKS;
	const finished = { [pack.pictures[0].id]: [100, 500] };
	expect(countFinished(pack, { started: [], finished })).toBe(1);
});
