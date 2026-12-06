import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("iconify-icon", () => ({}));

import "../color-palette.element";
import type { ColorPaletteElement } from "../color-palette.element";
import { TailwindElement } from "./tailwind.element";

class TestTailwindElement extends TailwindElement {
	resizeCount = 0;

	protected override onWindowResized(): void {
		this.resizeCount++;
	}

	getDimensions() {
		return {
			width: this.screenWidth,
			height: this.screenHeight,
			ratio: this.screenRatio,
		};
	}
}

if (!customElements.get("test-tailwind-el")) {
	customElements.define("test-tailwind-el", TestTailwindElement);
}

describe("TailwindElement", () => {
	afterEach(() => {
		document.body.innerHTML = "";
	});

	it("tracks window innerWidth/innerHeight accurately and cleans up resize listener", () => {
		Object.defineProperty(window, "innerWidth", {
			configurable: true,
			value: 1200,
		});
		Object.defineProperty(window, "innerHeight", {
			configurable: true,
			value: 800,
		});

		const el = document.createElement(
			"test-tailwind-el",
		) as TestTailwindElement;
		document.body.appendChild(el);

		expect(el.getDimensions()).toEqual({
			width: 1200,
			height: 800,
			ratio: 1.5,
		});
		const countAfterConnect = el.resizeCount;

		window.dispatchEvent(new Event("resize"));
		expect(el.resizeCount).toBe(countAfterConnect + 1);

		el.remove();
		window.dispatchEvent(new Event("resize"));
		expect(el.resizeCount).toBe(countAfterConnect + 1);
	});

	it("updates layout on screen orientation change and cleans up listener on disconnect", () => {
		const orientationTarget = new EventTarget();
		Object.defineProperty(window.screen, "orientation", {
			configurable: true,
			value: orientationTarget,
		});

		const el = document.createElement(
			"test-tailwind-el",
		) as TestTailwindElement;
		document.body.appendChild(el);
		const countAfterConnect = el.resizeCount;

		orientationTarget.dispatchEvent(new Event("change"));
		expect(el.resizeCount).toBe(countAfterConnect + 1);

		el.remove();
		orientationTarget.dispatchEvent(new Event("change"));
		expect(el.resizeCount).toBe(countAfterConnect + 1);
	});
});

describe("ColorPaletteElement", () => {
	afterEach(() => {
		document.body.innerHTML = "";
		localStorage.clear();
	});

	it("renders default colors and dispatches color-change on selection", async () => {
		const el = document.createElement("color-palette") as ColorPaletteElement;
		const onColorChange = vi.fn();
		el.addEventListener("color-change", onColorChange);
		document.body.appendChild(el);
		await el.updateComplete;

		const buttons = el.shadowRoot?.querySelectorAll<HTMLButtonElement>(
			'button[aria-label^="Select color"]',
		);
		expect(buttons?.length).toBeGreaterThan(10);

		const redButton = buttons?.item(2);
		expect(redButton).toBeTruthy();
		redButton?.click();
		expect(onColorChange).toHaveBeenCalledTimes(1);
		expect((onColorChange.mock.calls[0][0] as CustomEvent).detail).toBe(
			"#FF0000",
		);
	});

	it("recovers gracefully from corrupted localStorage", async () => {
		localStorage.setItem("color-palette", "{not-valid-json");
		const el = document.createElement("color-palette") as ColorPaletteElement;
		document.body.appendChild(el);
		await el.updateComplete;

		expect(el.colors.length).toBe(16);
	});
});
