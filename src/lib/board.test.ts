import { afterEach, describe, expect, it, vi } from "vitest";
import { CanvasBoard } from "./board";
import { BasePainter } from "./painter";
import { type PaintEvent, StrokeState } from "./types";

class MockPainter extends BasePainter {
	static instances: MockPainter[] = [];
	calls: Array<{ type: string; x: number; y: number }> = [];

	constructor(canvas: HTMLCanvasElement) {
		super(canvas);
		MockPainter.instances.push(this);
	}

	StartStroke(x: number, y: number): void {
		this.calls.push({ type: "start", x, y });
	}

	StrokeTo(x: number, y: number): void {
		this.calls.push({ type: "stroke", x, y });
	}

	EndStroke(x: number, y: number): void {
		this.calls.push({ type: "end", x, y });
	}
}

function createPointerEvent(
	type: string,
	options: PointerEventInit & { coalesced?: PointerEvent[] } = {},
): PointerEvent {
	const { coalesced, ...init } = options;
	const event = new PointerEvent(type, {
		bubbles: true,
		pointerId: 1,
		pointerType: "mouse",
		button: 0,
		...init,
	});
	if (coalesced) {
		Object.defineProperty(event, "getCoalescedEvents", {
			value: () => coalesced,
		});
	}
	return event;
}

function createCanvasStub(width = 400, height = 300) {
	const ctx = {
		fillStyle: "",
		fillRect: vi.fn(),
		clearRect: vi.fn(),
		drawImage: vi.fn(),
		imageSmoothingEnabled: true,
		imageSmoothingQuality: "high",
	} as unknown as CanvasRenderingContext2D;

	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	vi.spyOn(canvas, "getContext").mockReturnValue(ctx);
	vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue({
		left: 0,
		top: 0,
		right: width,
		bottom: height,
		width,
		height,
		x: 0,
		y: 0,
		toJSON: () => ({}),
	});
	document.body.appendChild(canvas);

	return { canvas, ctx };
}

describe("CanvasBoard", () => {
	const boardsToCleanup: CanvasBoard[] = [];

	afterEach(() => {
		for (const board of boardsToCleanup) {
			board.Destroy();
		}
		boardsToCleanup.length = 0;
		MockPainter.instances.length = 0;
		document.body.innerHTML = "";
	});

	it("emits start, stroke, and end paint events for pointer drawing", () => {
		const { canvas } = createCanvasStub();
		const board = new CanvasBoard(canvas, "client-1");
		boardsToCleanup.push(board);

		const painter = new MockPainter(canvas);
		board.RegisterPainter("mock", painter);
		board.SetActivePainter("mock");

		const events: PaintEvent[] = [];
		board.OnPaint = (event) => events.push(event);

		expect(canvas.style.touchAction).toBe("none");

		canvas.dispatchEvent(
			createPointerEvent("pointerdown", { clientX: 10, clientY: 20 }),
		);
		window.dispatchEvent(
			createPointerEvent("pointermove", { clientX: 30, clientY: 40 }),
		);
		window.dispatchEvent(
			createPointerEvent("pointerup", { clientX: 30, clientY: 40 }),
		);

		expect(events.map((e) => e.strokeState)).toEqual([
			StrokeState.Start,
			StrokeState.Stroke,
			StrokeState.End,
		]);
		expect(painter.calls).toEqual([
			{ type: "start", x: 10, y: 20 },
			{ type: "stroke", x: 30, y: 40 },
			{ type: "end", x: 30, y: 40 },
		]);
	});

	it("processes coalesced pointermove samples for smooth high-Hz touch/stylus strokes", () => {
		const { canvas } = createCanvasStub();
		const board = new CanvasBoard(canvas, "client-1");
		boardsToCleanup.push(board);

		const painter = new MockPainter(canvas);
		board.RegisterPainter("mock", painter);
		board.SetActivePainter("mock");

		canvas.dispatchEvent(
			createPointerEvent("pointerdown", {
				pointerId: 5,
				pointerType: "pen",
				clientX: 10,
				clientY: 10,
			}),
		);
		window.dispatchEvent(
			createPointerEvent("pointermove", {
				pointerId: 5,
				pointerType: "pen",
				clientX: 30,
				clientY: 30,
				coalesced: [
					createPointerEvent("pointermove", {
						pointerId: 5,
						pointerType: "pen",
						clientX: 20,
						clientY: 20,
					}),
					createPointerEvent("pointermove", {
						pointerId: 5,
						pointerType: "pen",
						clientX: 30,
						clientY: 30,
					}),
				],
			}),
		);

		expect(painter.calls).toEqual([
			{ type: "start", x: 10, y: 10 },
			{ type: "stroke", x: 20, y: 20 },
			{ type: "stroke", x: 30, y: 30 },
		]);
	});

	it("cancels an active touch stroke when a second finger touches down (pinch-to-zoom)", () => {
		const { canvas } = createCanvasStub();
		const board = new CanvasBoard(canvas, "client-1");
		boardsToCleanup.push(board);

		const painter = new MockPainter(canvas);
		board.RegisterPainter("mock", painter);
		board.SetActivePainter("mock");

		const events: PaintEvent[] = [];
		board.OnPaint = (event) => events.push(event);

		// First finger starts drawing
		canvas.dispatchEvent(
			createPointerEvent("pointerdown", {
				pointerId: 1,
				pointerType: "touch",
				clientX: 50,
				clientY: 50,
			}),
		);
		window.dispatchEvent(
			createPointerEvent("pointermove", {
				pointerId: 1,
				pointerType: "touch",
				clientX: 60,
				clientY: 60,
			}),
		);

		// Second finger touches down -> stroke is cleanly ended/cancelled
		window.dispatchEvent(
			createPointerEvent("pointerdown", {
				pointerId: 2,
				pointerType: "touch",
				clientX: 120,
				clientY: 120,
			}),
		);

		// Further movement while two fingers are down does not draw
		window.dispatchEvent(
			createPointerEvent("pointermove", {
				pointerId: 1,
				pointerType: "touch",
				clientX: 80,
				clientY: 80,
			}),
		);

		expect(events.map((e) => e.strokeState)).toEqual([
			StrokeState.Start,
			StrokeState.Stroke,
			StrokeState.End,
		]);
	});

	it("ignores touch input while a pen (stylus) stroke is active (palm rejection)", () => {
		const { canvas } = createCanvasStub();
		const board = new CanvasBoard(canvas, "client-1");
		boardsToCleanup.push(board);

		const painter = new MockPainter(canvas);
		board.RegisterPainter("mock", painter);
		board.SetActivePainter("mock");

		canvas.dispatchEvent(
			createPointerEvent("pointerdown", {
				pointerId: 10,
				pointerType: "pen",
				clientX: 20,
				clientY: 20,
			}),
		);
		// Accidental palm touch on canvas
		canvas.dispatchEvent(
			createPointerEvent("pointerdown", {
				pointerId: 11,
				pointerType: "touch",
				clientX: 200,
				clientY: 200,
			}),
		);
		// Stylus continues unaffected
		window.dispatchEvent(
			createPointerEvent("pointermove", {
				pointerId: 10,
				pointerType: "pen",
				clientX: 40,
				clientY: 40,
			}),
		);

		expect(painter.calls).toEqual([
			{ type: "start", x: 20, y: 20 },
			{ type: "stroke", x: 40, y: 40 },
		]);
	});

	it("cleanly ends stroke on pointercancel", () => {
		const { canvas } = createCanvasStub();
		const board = new CanvasBoard(canvas, "client-1");
		boardsToCleanup.push(board);

		const painter = new MockPainter(canvas);
		board.RegisterPainter("mock", painter);
		board.SetActivePainter("mock");

		const events: PaintEvent[] = [];
		board.OnPaint = (event) => events.push(event);

		canvas.dispatchEvent(
			createPointerEvent("pointerdown", {
				pointerId: 3,
				pointerType: "touch",
				clientX: 10,
				clientY: 10,
			}),
		);
		window.dispatchEvent(
			createPointerEvent("pointercancel", {
				pointerId: 3,
				pointerType: "touch",
				clientX: 10,
				clientY: 10,
			}),
		);
		window.dispatchEvent(
			createPointerEvent("pointermove", {
				pointerId: 3,
				pointerType: "touch",
				clientX: 50,
				clientY: 50,
			}),
		);

		expect(events.map((e) => e.strokeState)).toEqual([
			StrokeState.Start,
			StrokeState.End,
		]);
	});

	it("resumes stroke cleanly when dragging outside canvas and re-entering", () => {
		const { canvas } = createCanvasStub(200, 200);
		const board = new CanvasBoard(canvas, "client-1");
		boardsToCleanup.push(board);

		const painter = new MockPainter(canvas);
		board.RegisterPainter("mock", painter);
		board.SetActivePainter("mock");

		const events: PaintEvent[] = [];
		board.OnPaint = (event) => events.push(event);

		canvas.dispatchEvent(
			createPointerEvent("pointerdown", { clientX: 50, clientY: 50 }),
		);
		window.dispatchEvent(
			createPointerEvent("pointermove", { clientX: 80, clientY: 50 }),
		);
		// Leave canvas
		window.dispatchEvent(
			createPointerEvent("pointermove", { clientX: 250, clientY: 50 }),
		);
		// Re-enter canvas
		window.dispatchEvent(
			createPointerEvent("pointermove", { clientX: 150, clientY: 50 }),
		);

		expect(events.map((e) => e.strokeState)).toEqual([
			StrokeState.Start,
			StrokeState.Stroke,
			StrokeState.End,
			StrokeState.Start,
		]);
	});

	it("suppresses drawing events while panning mode is enabled", () => {
		const { canvas } = createCanvasStub();
		const board = new CanvasBoard(canvas, "client-1");
		boardsToCleanup.push(board);

		const painter = new MockPainter(canvas);
		board.RegisterPainter("mock", painter);
		board.SetActivePainter("mock");
		board.SetPanningMode(true);

		const onPaint = vi.fn();
		board.OnPaint = onPaint;

		canvas.dispatchEvent(
			createPointerEvent("pointerdown", { clientX: 10, clientY: 10 }),
		);
		window.dispatchEvent(
			createPointerEvent("pointermove", { clientX: 20, clientY: 20 }),
		);
		window.dispatchEvent(
			createPointerEvent("pointerup", { clientX: 20, clientY: 20 }),
		);

		expect(onPaint).not.toHaveBeenCalled();
		expect(painter.calls).toHaveLength(0);
	});

	it("isolates remote painter instances per source via ApplyPaint", () => {
		const { canvas } = createCanvasStub();
		const board = new CanvasBoard(canvas, "local");
		boardsToCleanup.push(board);

		const basePainter = new MockPainter(canvas);
		board.RegisterPainter("mock", basePainter);

		board.ApplyPaint({
			source: "peer-a",
			painter: "mock",
			strokeState: StrokeState.Start,
			x: 10,
			y: 10,
			foregroundColor: "#ff0000",
			backgroundColor: "#ffffff",
			size: 2,
		});
		board.ApplyPaint({
			source: "peer-b",
			painter: "mock",
			strokeState: StrokeState.Start,
			x: 50,
			y: 50,
			foregroundColor: "#0000ff",
			backgroundColor: "#ffffff",
			size: 3,
		});

		// 1 base painter + 2 isolated remote painter instances
		expect(MockPainter.instances).toHaveLength(3);
		expect(MockPainter.instances[1].calls).toEqual([
			{ type: "start", x: 10, y: 10 },
		]);
		expect(MockPainter.instances[2].calls).toEqual([
			{ type: "start", x: 50, y: 50 },
		]);
	});

	it("removes pointer event listeners on Destroy()", () => {
		const { canvas } = createCanvasStub();
		const board = new CanvasBoard(canvas, "client-1");
		const painter = new MockPainter(canvas);
		board.RegisterPainter("mock", painter);
		board.SetActivePainter("mock");

		const onPaint = vi.fn();
		board.OnPaint = onPaint;

		board.Destroy();

		canvas.dispatchEvent(
			createPointerEvent("pointerdown", { clientX: 15, clientY: 15 }),
		);
		expect(onPaint).not.toHaveBeenCalled();
	});

	it("updates display size without clearing or resizing the backing canvas", () => {
		const { canvas, ctx } = createCanvasStub(800, 600);
		const board = new CanvasBoard(canvas, "client-1");
		boardsToCleanup.push(board);

		vi.mocked(ctx.fillRect).mockClear();

		// Simulate portrait -> landscape -> portrait display resizing
		board.SetDisplaySize(310, 232.5);
		expect(canvas.style.width).toBe("310px");
		expect(canvas.style.height).toBe("233px");
		expect(canvas.width).toBe(800);
		expect(canvas.height).toBe(600);

		board.SetDisplaySize(600, 450);
		expect(canvas.style.width).toBe("600px");
		expect(canvas.style.height).toBe("450px");
		expect(canvas.width).toBe(800);
		expect(canvas.height).toBe(600);

		// Backing canvas was never cleared
		expect(ctx.fillRect).not.toHaveBeenCalled();
	});

	it("maps pointer coordinates from scaled display bounds to logical canvas coordinates", () => {
		const { canvas } = createCanvasStub(800, 600);
		// Simulate mobile portrait display bounds (half size: 400x300 at offset 20, 40)
		vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue({
			left: 20,
			top: 40,
			right: 420,
			bottom: 340,
			width: 400,
			height: 300,
			x: 20,
			y: 40,
			toJSON: () => ({}),
		});

		const board = new CanvasBoard(canvas, "client-1");
		boardsToCleanup.push(board);

		const painter = new MockPainter(canvas);
		board.RegisterPainter("mock", painter);
		board.SetActivePainter("mock");

		// Tap at visual center of the 400x300 display box -> (400, 300) in 800x600 canvas
		canvas.dispatchEvent(
			createPointerEvent("pointerdown", {
				pointerType: "touch",
				clientX: 220,
				clientY: 190,
			}),
		);
		expect(painter.calls).toEqual([{ type: "start", x: 400, y: 300 }]);
	});

	it("synchronously retains drawing via offscreen snapshot across rapid Resize() calls", () => {
		const { canvas, ctx } = createCanvasStub(400, 300);
		const snapshotCtx = {
			drawImage: vi.fn(),
		} as unknown as CanvasRenderingContext2D;

		const originalCreateElement = document.createElement.bind(document);
		const createSpy = vi
			.spyOn(document, "createElement")
			.mockImplementation((tagName: string) => {
				const el = originalCreateElement(tagName);
				if (tagName === "canvas") {
					vi.spyOn(el as HTMLCanvasElement, "getContext").mockReturnValue(
						snapshotCtx,
					);
				}
				return el;
			});

		try {
			const board = new CanvasBoard(canvas, "client-1");
			boardsToCleanup.push(board);
			vi.mocked(ctx.drawImage).mockClear();

			// Rapid orientation changes: portrait -> landscape
			board.Resize(300, 225, 300 / 800);
			board.Resize(600, 450, 600 / 800);

			expect(canvas.width).toBe(600);
			expect(canvas.height).toBe(450);
			// Both resizes synchronously snapshotted and redrew the previous canvas
			expect(snapshotCtx.drawImage).toHaveBeenCalledTimes(2);
			expect(ctx.drawImage).toHaveBeenCalledTimes(2);

			// Calling Resize with the same dimensions should be a no-op
			board.Resize(600, 450, 600 / 800);
			expect(ctx.drawImage).toHaveBeenCalledTimes(2);
		} finally {
			createSpy.mockRestore();
		}
	});
});
