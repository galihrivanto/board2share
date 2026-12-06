import { BasePainter } from "./painter";
import Queue from "./queue";

export interface RgbaColor {
	r: number;
	g: number;
	b: number;
	a: number;
}

export function parseColorToRgba(input: string): RgbaColor | null {
	const value = input.trim();

	if (value.startsWith("#")) {
		const hex = value.slice(1);
		if (hex.length === 3) {
			const r = Number.parseInt(hex[0] + hex[0], 16);
			const g = Number.parseInt(hex[1] + hex[1], 16);
			const b = Number.parseInt(hex[2] + hex[2], 16);
			if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
			return { r, g, b, a: 255 };
		}
		if (hex.length === 6 || hex.length === 8) {
			const r = Number.parseInt(hex.slice(0, 2), 16);
			const g = Number.parseInt(hex.slice(2, 4), 16);
			const b = Number.parseInt(hex.slice(4, 6), 16);
			const a = hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) : 255;
			if (
				Number.isNaN(r) ||
				Number.isNaN(g) ||
				Number.isNaN(b) ||
				Number.isNaN(a)
			) {
				return null;
			}
			return { r, g, b, a };
		}
		return null;
	}

	const rgbaMatch = value.match(
		/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(\d*\.?\d+))?\s*\)$/i,
	);
	if (rgbaMatch) {
		const r = Math.min(255, Number.parseInt(rgbaMatch[1], 10));
		const g = Math.min(255, Number.parseInt(rgbaMatch[2], 10));
		const b = Math.min(255, Number.parseInt(rgbaMatch[3], 10));
		const alphaFloat =
			rgbaMatch[4] !== undefined ? Number.parseFloat(rgbaMatch[4]) : 1;
		const a = Math.round(Math.min(1, Math.max(0, alphaFloat)) * 255);
		return { r, g, b, a };
	}

	return null;
}

export class PaintBucketPainter extends BasePainter {
	private getColorAtPixel(
		imageData: ImageData,
		x: number,
		y: number,
	): RgbaColor {
		const data = imageData.data;
		const idx = 4 * (this.width * y + x);
		return {
			r: data[idx],
			g: data[idx + 1],
			b: data[idx + 2],
			a: data[idx + 3],
		};
	}

	private setColorAtPixel(
		imageData: ImageData,
		color: RgbaColor,
		x: number,
		y: number,
	) {
		const data = imageData.data;
		const idx = 4 * (this.width * y + x);

		data[idx] = color.r & 0xff;
		data[idx + 1] = color.g & 0xff;
		data[idx + 2] = color.b & 0xff;
		data[idx + 3] = color.a & 0xff;
	}

	private colorsMatch(a: RgbaColor, b: RgbaColor, tolerance = 20): boolean {
		return (
			Math.abs(a.r - b.r) <= tolerance &&
			Math.abs(a.g - b.g) <= tolerance &&
			Math.abs(a.b - b.b) <= tolerance &&
			Math.abs(a.a - b.a) <= tolerance
		);
	}

	private floodFill(x: number, y: number, fillColor: RgbaColor): void {
		if (!this.context || this.width <= 0 || this.height <= 0) return;
		if (x < 0 || x >= this.width || y < 0 || y >= this.height) return;

		const data = this.context.getImageData(0, 0, this.width, this.height);
		const targetColor = this.getColorAtPixel(data, x, y);

		if (this.colorsMatch(targetColor, fillColor)) {
			return;
		}

		const queue = new Queue<[number, number]>();
		queue.enqueue([x, y]);

		const visited = new Uint8Array(this.width * this.height);

		while (!queue.isEmpty()) {
			const next = queue.dequeue();
			if (!next) break;
			const [curX, curY] = next;
			const visitIdx = curY * this.width + curX;
			if (visited[visitIdx]) continue;

			visited[visitIdx] = 1;
			const currentColor = this.getColorAtPixel(data, curX, curY);

			if (this.colorsMatch(currentColor, targetColor)) {
				this.setColorAtPixel(data, fillColor, curX, curY);

				const neighbors: [number, number][] = [
					[curX - 1, curY],
					[curX, curY - 1],
					[curX + 1, curY],
					[curX, curY + 1],
				];

				for (const [neighborX, neighborY] of neighbors) {
					if (
						neighborX >= 0 &&
						neighborX < this.width &&
						neighborY >= 0 &&
						neighborY < this.height &&
						!visited[neighborY * this.width + neighborX]
					) {
						queue.enqueue([neighborX, neighborY]);
					}
				}
			}
		}

		this.context.putImageData(data, 0, 0);
	}

	StartStroke(_x: number, _y: number): void {
		// nothing to do
	}

	StrokeTo(_x: number, _y: number): void {
		// nothing to do
	}

	EndStroke(x: number, y: number): void {
		if (!this.context) return;

		const replacementColor = parseColorToRgba(this.foregroundColor);
		if (!replacementColor) return;

		this.floodFill(Math.round(x), Math.round(y), replacementColor);
	}
}
