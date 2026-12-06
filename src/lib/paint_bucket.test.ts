import { describe, expect, it, vi } from "vitest";
import { PaintBucketPainter, parseColorToRgba } from "./paint_bucket";

function createMockCanvas(width: number, height: number, initial: number[]) {
	const data = new Uint8ClampedArray(initial);
	const imageData = {
		width,
		height,
		data,
	} as unknown as ImageData;

	const ctx = {
		getImageData: vi.fn(() => imageData),
		putImageData: vi.fn(),
	} as unknown as CanvasRenderingContext2D;

	const canvas = {
		width,
		height,
		getContext: vi.fn(() => ctx),
	} as unknown as HTMLCanvasElement;

	return { canvas, ctx, data };
}

describe("parseColorToRgba", () => {
	it("parses 6-digit hex colors", () => {
		expect(parseColorToRgba("#ff8800")).toEqual({
			r: 255,
			g: 136,
			b: 0,
			a: 255,
		});
	});

	it("parses 3-digit hex colors", () => {
		expect(parseColorToRgba("#0f8")).toEqual({
			r: 0,
			g: 255,
			b: 136,
			a: 255,
		});
	});

	it("parses 8-digit hex colors with alpha", () => {
		expect(parseColorToRgba("#11223380")).toEqual({
			r: 17,
			g: 34,
			b: 51,
			a: 128,
		});
	});

	it("parses rgb() and rgba() strings", () => {
		expect(parseColorToRgba("rgb(10, 20, 30)")).toEqual({
			r: 10,
			g: 20,
			b: 30,
			a: 255,
		});
		expect(parseColorToRgba("rgba(0, 0, 0, 1)")).toEqual({
			r: 0,
			g: 0,
			b: 0,
			a: 255,
		});
		expect(parseColorToRgba("rgba(255, 0, 128, 0.5)")).toEqual({
			r: 255,
			g: 0,
			b: 128,
			a: 128,
		});
	});

	it("returns null for invalid color inputs", () => {
		expect(parseColorToRgba("not-a-color")).toBeNull();
		expect(parseColorToRgba("#12345")).toBeNull();
	});
});

describe("PaintBucketPainter", () => {
	it("flood fills contiguous matching pixels without crossing a border", () => {
		// 3x3 grid: left column white, middle column black wall, right column white
		const W = [255, 255, 255, 255];
		const B = [0, 0, 0, 255];
		const pixels = [...W, ...B, ...W, ...W, ...B, ...W, ...W, ...B, ...W];

		const { canvas, ctx, data } = createMockCanvas(3, 3, pixels);
		const bucket = new PaintBucketPainter(canvas);
		bucket.SetForegroundColor("#ff0000");
		bucket.EndStroke(0, 0);

		expect(ctx.putImageData).toHaveBeenCalledTimes(1);

		// Left column should be red
		for (const y of [0, 1, 2]) {
			const idx = 4 * (y * 3 + 0);
			expect(Array.from(data.slice(idx, idx + 4))).toEqual([255, 0, 0, 255]);
		}
		// Middle wall remains black
		for (const y of [0, 1, 2]) {
			const idx = 4 * (y * 3 + 1);
			expect(Array.from(data.slice(idx, idx + 4))).toEqual(B);
		}
		// Right column remains white
		for (const y of [0, 1, 2]) {
			const idx = 4 * (y * 3 + 2);
			expect(Array.from(data.slice(idx, idx + 4))).toEqual(W);
		}
	});

	it("ignores out-of-bounds coordinates safely", () => {
		const { canvas, ctx } = createMockCanvas(2, 2, new Array(16).fill(255));
		const bucket = new PaintBucketPainter(canvas);
		bucket.SetForegroundColor("#00ff00");
		bucket.EndStroke(-1, 0);
		bucket.EndStroke(2, 2);

		expect(ctx.putImageData).not.toHaveBeenCalled();
	});
});
