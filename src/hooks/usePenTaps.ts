import { useEffect } from "react";

/** Further than this between down and up, in CSS px, it's not a tap */
const MAX_TAP_PX = 12;
/** The browser's own click comes within this long, if it does */
const CLICK_WAIT_MS = 400;

/** What a tap there would press. Text and color fields are left to the browser */
function controlAt(target: EventTarget | null) {
	if (!(target instanceof Element)) return null;
	if (!target.closest("[role=dialog], [role=alertdialog]")) return null;
	const found = target.closest("button, input, label");
	const control = found instanceof HTMLLabelElement ? found.control : found;
	if (control instanceof HTMLButtonElement) return control;
	const isRadio =
		control instanceof HTMLInputElement && control.type === "radio";
	return isRadio ? control : null;
}

/**
 * Presses buttons in dialogs as soon as a pen is lifted off them. On iPads the
 * slightest movement of an Apple Pencil can keep a tap from becoming a click.
 */
export function usePenTaps() {
	useEffect(() => {
		let down: {
			control: HTMLElement;
			id: number;
			x: number;
			y: number;
		} | null = null;
		let ignoreClicksUntil = 0;
		const abort = new AbortController();
		const options = { signal: abort.signal, capture: true };

		const handleDown = (e: PointerEvent) => {
			if (e.pointerType !== "pen") return;
			const control = e.button === 0 ? controlAt(e.target) : null;
			down = control && {
				control,
				id: e.pointerId,
				x: e.clientX,
				y: e.clientY,
			};
		};
		const handleUp = (e: PointerEvent) => {
			if (e.pointerId !== down?.id) return;
			const { control, x, y } = down;
			down = null;
			if (Math.hypot(e.clientX - x, e.clientY - y) > MAX_TAP_PX) return;
			control.click();
			ignoreClicksUntil = performance.now() + CLICK_WAIT_MS;
		};
		const handleCancel = () => {
			down = null;
		};
		// Or a switch would go straight back, and a closed dialog's button would
		// press what was behind it
		const handleClick = (e: MouseEvent) => {
			if (!e.isTrusted || performance.now() > ignoreClicksUntil) return;
			e.preventDefault();
			e.stopPropagation();
		};
		window.addEventListener("pointerdown", handleDown, options);
		window.addEventListener("pointerup", handleUp, options);
		window.addEventListener("pointercancel", handleCancel, options);
		window.addEventListener("click", handleClick, options);
		return () => abort.abort();
	}, []);
}
