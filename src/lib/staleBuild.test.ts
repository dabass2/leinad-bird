// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { shouldReloadForUpdate } from "./staleBuild";

const safariError = new TypeError("Importing a module script failed.");

describe("shouldReloadForUpdate", () => {
	beforeEach(() => sessionStorage.clear());

	it("reloads for every update, though Safari's error is always the same", () => {
		expect(shouldReloadForUpdate(safariError, sessionStorage, 1e12)).toBe(true);
		expect(shouldReloadForUpdate(safariError, sessionStorage, 1e12 + 6e4)).toBe(
			true,
		);
	});

	it("stops if reloading didn't help", () => {
		shouldReloadForUpdate(safariError, sessionStorage, 1e12);
		expect(shouldReloadForUpdate(safariError, sessionStorage, 1e12 + 2e3)).toBe(
			false,
		);
	});

	it("leaves other errors alone", () => {
		expect(shouldReloadForUpdate(new Error("Nope"), sessionStorage)).toBe(
			false,
		);
	});
});
