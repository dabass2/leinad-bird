// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
	AlertDialog,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogTitle,
} from "./alert-dialog";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "./dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "./dropdown-menu";

afterEach(cleanup);

/**
 * Whether a scroll lock cancels a move that stays in place. A pencil sends those
 * during a tap, and Safari then drops the click.
 */
function isMoveCanceled(target: Element, touchType: "direct" | "stylus") {
	const move = new Event("touchmove", { bubbles: true, cancelable: true });
	const touches = [{ clientX: 0, clientY: 0, touchType }];
	Object.assign(move, { touches, changedTouches: touches });
	// jsdom selects what has focus, and some locks let a selection be dragged
	window.getSelection()?.removeAllRanges();
	target.dispatchEvent(move);
	return move.defaultPrevented;
}

describe("tapping a button in a dialog", () => {
	const dialogs = {
		Dialog: (
			<Dialog open>
				<DialogContent showCloseButton={false}>
					<DialogTitle>Title</DialogTitle>
					<DialogDescription>Text</DialogDescription>
					<button type="button">Start</button>
				</DialogContent>
			</Dialog>
		),
		AlertDialog: (
			<AlertDialog open>
				<AlertDialogContent>
					<AlertDialogTitle>Title</AlertDialogTitle>
					<AlertDialogDescription>Text</AlertDialogDescription>
					<button type="button">Start</button>
				</AlertDialogContent>
			</AlertDialog>
		),
	};
	for (const [name, dialog] of Object.entries(dialogs)) {
		it(`isn't undone by a scroll lock in ${name}`, () => {
			render(dialog);
			const button = screen.getByRole("button", { name: "Start" });
			expect(isMoveCanceled(button, "stylus")).toBe(false);
			expect(isMoveCanceled(button, "direct")).toBe(false);
		});
	}
});

describe("tapping an item in a menu", () => {
	it("isn't undone by a scroll lock", () => {
		render(
			<DropdownMenu open>
				<DropdownMenuTrigger>More</DropdownMenuTrigger>
				<DropdownMenuContent>
					<DropdownMenuItem>Start over</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>,
		);
		const item = screen.getByRole("menuitem", { name: "Start over" });
		expect(isMoveCanceled(item, "stylus")).toBe(false);
		expect(isMoveCanceled(item, "direct")).toBe(false);
	});
});
