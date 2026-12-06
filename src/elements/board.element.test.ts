import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("iconify-icon", () => ({}));
vi.mock("@vercel/analytics", () => ({ inject: vi.fn() }));

import "./board.element";
import type { Board } from "./board.element";

describe("Board (<app-board>)", () => {
	afterEach(() => {
		document.body.innerHTML = "";
	});

	it("preserves native Node.isConnected, initializes CanvasBoard, and registers all 5 painters", async () => {
		const el = document.createElement("app-board") as Board;
		document.body.appendChild(el);
		await el.updateComplete;
		// Allow second update after registerPainters() updates reactive state
		await el.updateComplete;

		expect(el.isConnected).toBe(true);
		expect(el.board).not.toBeNull();
		expect(el.painters.map((p) => p.name)).toEqual([
			"pencil",
			"brush",
			"spray",
			"paint",
			"eraser",
		]);

		const canvas = el.shadowRoot?.querySelector("canvas");
		expect(canvas).toBeTruthy();
		expect(canvas?.width).toBe(800);
		expect(canvas?.height).toBe(600);
		expect(canvas?.style.width).toMatch(/^\d+px$/);
		expect(canvas?.style.height).toMatch(/^\d+px$/);

		// All 5 painter buttons + pan button rendered in the left toolbox
		const toolButtons = el.shadowRoot?.querySelectorAll(
			'toolbox-group[orientation="vertical"] toolbox-button',
		);
		expect(toolButtons?.length).toBe(6);
	});
});
