import {
	type IBoard,
	type IPainter,
	type PaintEvent,
	StrokeState,
} from "./types";

type PainterConstructor = new (canvas: HTMLCanvasElement) => IPainter;

// CanvasBoard is canvas implementation leveraging canvas element
export class CanvasBoard implements IBoard {
	private _clientID = "";
	private _canvas: HTMLCanvasElement;
	private _painters: Map<string, IPainter> = new Map<string, IPainter>();
	private _activePainterInstances: Map<string, IPainter> = new Map<
		string,
		IPainter
	>();
	private _activePainterName = "";
	private _activePainter: IPainter | null = null;
	private _backgroundColor = "rgba(255,255,255,1)";
	private _foregroundColor = "rgba(0,0,0,1)";
	private _strokeState: StrokeState = StrokeState.End;
	private _strokeSize = 1;
	private _unit = 1;
	private _panningMode = false;

	private _activePointerId: number | null = null;
	private _activePointerType: string | null = null;
	private _touchPointerIds = new Set<number>();
	private _lastPoint: { x: number; y: number } | null = null;

	OnPaint?: (event: PaintEvent) => void;
	TransformCoordinates?: (x: number, y: number) => { x: number; y: number };

	private readonly handleWindowPointerDown = (e: PointerEvent) => {
		if (e.pointerType === "touch") {
			this._touchPointerIds.add(e.pointerId);
			// Second finger arrived (e.g. pinch-zoom / two-finger pan):
			// cancel any active single-finger touch stroke immediately.
			if (
				this._touchPointerIds.size > 1 &&
				this._activePointerType === "touch"
			) {
				this.CancelStroke();
			}
		}
	};

	private readonly handleCanvasPointerDown = (e: PointerEvent) => {
		if (this._panningMode) return;
		if (e.pointerType === "mouse" && e.button !== 0) return;

		if (e.pointerType === "touch") {
			this._touchPointerIds.add(e.pointerId);
			// Palm rejection: ignore touch while stylus (pen) is drawing,
			// and ignore touch when multi-touch gesture is active.
			if (this._activePointerType === "pen" || this._touchPointerIds.size > 1) {
				if (this._activePointerType === "touch") {
					this.CancelStroke();
				}
				return;
			}
		}

		// Only one active drawing pointer at a time
		if (this._activePointerId !== null) return;

		this._activePointerId = e.pointerId;
		this._activePointerType = e.pointerType;

		try {
			this._canvas.setPointerCapture?.(e.pointerId);
		} catch {
			// Ignore synthetic events without an active pointer capture target
		}

		this.strokeStart(e);
	};

	private readonly handlePointerMove = (e: PointerEvent) => {
		if (this._panningMode) return;
		if (
			this._activePointerId === null ||
			e.pointerId !== this._activePointerId
		) {
			return;
		}
		if (this._activePointerType === "touch" && this._touchPointerIds.size > 1) {
			this.CancelStroke();
			return;
		}

		// Use coalesced events on high-refresh-rate touch/stylus displays for smoother strokes
		const coalesced =
			typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
		const samples = coalesced.length > 0 ? coalesced : [e];

		for (const sample of samples) {
			this.strokeMove(sample);
		}
	};

	private readonly handlePointerUp = (e: PointerEvent) => {
		if (e.pointerType === "touch") {
			this._touchPointerIds.delete(e.pointerId);
		}

		if (
			this._activePointerId === null ||
			e.pointerId !== this._activePointerId
		) {
			return;
		}

		this.releasePointer(e.pointerId);
		if (!this._panningMode) {
			this.strokeEnd(e);
		}
		this._activePointerId = null;
		this._activePointerType = null;
	};

	private readonly handlePointerCancel = (e: PointerEvent) => {
		if (e.pointerType === "touch") {
			this._touchPointerIds.delete(e.pointerId);
		}

		if (
			this._activePointerId === null ||
			e.pointerId !== this._activePointerId
		) {
			return;
		}

		this.CancelStroke();
	};

	constructor(element: HTMLCanvasElement, clientID: string) {
		this._canvas = element;
		this._clientID = clientID;
		this._canvas.style.touchAction = "none";
		this.clearCanvas(false);

		this.setupEventListeners();
	}

	private get bounds(): DOMRect {
		return this._canvas.getBoundingClientRect();
	}

	private pointerInsideCanvas(x: number, y: number): boolean {
		return (
			x >= 0 && x <= this._canvas.width && y >= 0 && y <= this._canvas.height
		);
	}

	private getPointerPosition(e: PointerEvent | MouseEvent | Touch) {
		const bounds = this.bounds;
		const scaleX = bounds.width > 0 ? this._canvas.width / bounds.width : 1;
		const scaleY = bounds.height > 0 ? this._canvas.height / bounds.height : 1;
		const rawPos = {
			x: (e.clientX - bounds.left) * scaleX,
			y: (e.clientY - bounds.top) * scaleY,
		};

		if (this.TransformCoordinates) {
			return this.TransformCoordinates(rawPos.x, rawPos.y);
		}

		return rawPos;
	}

	private releasePointer(pointerId: number): void {
		try {
			if (this._canvas.hasPointerCapture?.(pointerId)) {
				this._canvas.releasePointerCapture(pointerId);
			}
		} catch {
			// Ignore if capture is already released
		}
	}

	private setupEventListeners(): void {
		this._canvas.addEventListener("pointerdown", this.handleCanvasPointerDown);
		window.addEventListener("pointerdown", this.handleWindowPointerDown, {
			capture: true,
		});
		window.addEventListener("pointermove", this.handlePointerMove);
		window.addEventListener("pointerup", this.handlePointerUp);
		window.addEventListener("pointercancel", this.handlePointerCancel);
	}

	Destroy(): void {
		this._canvas.removeEventListener(
			"pointerdown",
			this.handleCanvasPointerDown,
		);
		window.removeEventListener("pointerdown", this.handleWindowPointerDown, {
			capture: true,
		});
		window.removeEventListener("pointermove", this.handlePointerMove);
		window.removeEventListener("pointerup", this.handlePointerUp);
		window.removeEventListener("pointercancel", this.handlePointerCancel);
		this._activePainterInstances.clear();
		this._touchPointerIds.clear();
		this._activePointerId = null;
		this._activePointerType = null;
		this._lastPoint = null;
	}

	CancelStroke(): void {
		if (this._activePointerId !== null) {
			this.releasePointer(this._activePointerId);
		}

		if (
			this._activePainter &&
			(this._strokeState === StrokeState.Start ||
				this._strokeState === StrokeState.Stroke) &&
			this._lastPoint
		) {
			this._strokeState = StrokeState.End;
			this._activePainter.EndStroke(this._lastPoint.x, this._lastPoint.y);
			this.emitPaintEvent(this._lastPoint.x, this._lastPoint.y);
		} else {
			this._strokeState = StrokeState.End;
		}

		this._activePointerId = null;
		this._activePointerType = null;
		this._lastPoint = null;
	}

	private strokeEnd(e: PointerEvent | MouseEvent | Touch) {
		if (!this._activePainter) return;

		this._strokeState = StrokeState.End;
		const pos = this.getPointerPosition(e);
		this._lastPoint = null;
		if (!this.pointerInsideCanvas(pos.x, pos.y)) {
			return;
		}

		this._activePainter.EndStroke(pos.x, pos.y);
		this.emitPaintEvent(pos.x, pos.y);
	}

	private strokeMove(e: PointerEvent | MouseEvent | Touch) {
		if (!this._activePainter) return;

		const pos = this.getPointerPosition(e);
		if (!this.pointerInsideCanvas(pos.x, pos.y)) {
			if (this._strokeState === StrokeState.Stroke) {
				this._activePainter.EndStroke(pos.x, pos.y);
				this.emitPaintEvent(pos.x, pos.y, StrokeState.End);
			}

			if (
				this._strokeState === StrokeState.Start ||
				this._strokeState === StrokeState.Stroke ||
				this._strokeState === StrokeState.StartOutside
			) {
				this._strokeState = StrokeState.StrokeOutside;
			}

			return;
		}

		this._lastPoint = pos;

		switch (this._strokeState) {
			case StrokeState.Start:
				this._strokeState = StrokeState.Stroke;
				this._activePainter.StrokeTo(pos.x, pos.y);
				break;
			case StrokeState.Stroke:
				this._activePainter.StrokeTo(pos.x, pos.y);
				break;
			case StrokeState.StartOutside:
			case StrokeState.StrokeOutside:
				this._strokeState = StrokeState.Start;
				this._activePainter.StartStroke(pos.x, pos.y);
				break;
			default:
				return;
		}

		this.emitPaintEvent(pos.x, pos.y);
	}

	private strokeStart(e: PointerEvent | MouseEvent | Touch) {
		if (!this._activePainter) return;

		const pos = this.getPointerPosition(e);
		if (!this.pointerInsideCanvas(pos.x, pos.y)) {
			this._strokeState = StrokeState.StartOutside;
			return;
		}

		this._lastPoint = pos;
		this._strokeState = StrokeState.Start;
		this._activePainter.StartStroke(pos.x, pos.y);
		this.emitPaintEvent(pos.x, pos.y);
	}

	private emitPaintEvent(x: number, y: number, state?: StrokeState): void {
		if (!this.OnPaint) return;

		const event: PaintEvent = {
			source: this._clientID,
			painter: this._activePainterName,
			strokeState: state ?? this._strokeState,
			x: x / this._unit,
			y: y / this._unit,
			foregroundColor: this._foregroundColor,
			backgroundColor: this._backgroundColor,
			size: this._strokeSize / this._unit,
		};

		this.OnPaint(event);
	}

	RegisterPainter(name: string, painter: IPainter): void {
		this._painters.set(name, painter);
	}

	SetStrokeSize(size: number): void {
		this._strokeSize = size;
		if (this._activePainter !== null) {
			this._activePainter.SetSize(size);
		}
	}

	SetActivePainter(name: string): void {
		if (this._painters.has(name)) {
			this._activePainterName = name;
			this._activePainter = this._painters.get(name) ?? null;
			this._activePainter?.SetForegroundColor(this._foregroundColor);
			this._activePainter?.SetBackgroundColor(this._backgroundColor);
			this._activePainter?.SetSize(this._strokeSize);
		}
	}

	SetPanningMode(enabled: boolean): void {
		this._panningMode = enabled;
		if (enabled) {
			this.CancelStroke();
		}
	}

	ChangeForegroundColor(color: string): void {
		this._foregroundColor = color;
		if (this._activePainter !== null) {
			this._activePainter.SetForegroundColor(color);
		}
	}

	ChangeBackgroundColor(color: string): void {
		this._backgroundColor = color;
		this._canvas.style.backgroundColor = color;
		if (this._activePainter !== null) {
			this._activePainter.SetBackgroundColor(color);
		}
	}

	private clearCanvas(emit: boolean): void {
		if (this._canvas?.getContext) {
			const ctx = this._canvas.getContext("2d");
			if (ctx) {
				ctx.fillStyle = this._backgroundColor;
				ctx.fillRect(0, 0, this._canvas.width, this._canvas.height);
				if (emit) {
					this.emitPaintEvent(0, 0, StrokeState.Clear);
				}
			}
		}
	}

	Clear(): void {
		this.clearCanvas(true);
	}

	SetDisplaySize(width: number, height: number): void {
		const targetWidth = Math.max(1, Math.round(width));
		const targetHeight = Math.max(1, Math.round(height));
		this._canvas.style.width = `${targetWidth}px`;
		this._canvas.style.height = `${targetHeight}px`;
	}

	Resize(width: number, height: number, unit: number): void {
		const targetWidth = Math.max(1, Math.round(width));
		const targetHeight = Math.max(1, Math.round(height));

		if (
			this._canvas.width === targetWidth &&
			this._canvas.height === targetHeight
		) {
			this._unit = unit;
			return;
		}

		const ctx = this._canvas.getContext("2d");
		if (!ctx) return;

		const oldWidth = this._canvas.width;
		const oldHeight = this._canvas.height;

		if (oldWidth === 0 || oldHeight === 0) {
			this._canvas.width = targetWidth;
			this._canvas.height = targetHeight;
			this._unit = unit;
			this.clearCanvas(false);
			return;
		}

		// Synchronously snapshot current pixels to an offscreen canvas so rapid
		// resize/orientation events never race or wipe the drawing.
		const snapshot = document.createElement("canvas");
		snapshot.width = oldWidth;
		snapshot.height = oldHeight;
		const snapshotCtx = snapshot.getContext("2d");
		if (snapshotCtx) {
			snapshotCtx.drawImage(this._canvas, 0, 0);
		}

		this._canvas.width = targetWidth;
		this._canvas.height = targetHeight;
		this._unit = unit;

		ctx.fillStyle = this._backgroundColor;
		ctx.fillRect(0, 0, targetWidth, targetHeight);

		if (snapshotCtx) {
			ctx.imageSmoothingEnabled = true;
			ctx.imageSmoothingQuality = "high";
			ctx.drawImage(
				snapshot,
				0,
				0,
				oldWidth,
				oldHeight,
				0,
				0,
				targetWidth,
				targetHeight,
			);
		}
	}

	ApplyPaint(event: PaintEvent): void {
		const originalPainter = this._painters.get(event.painter);
		if (!originalPainter) return;

		// Get or create painter instance for this source
		const sourceKey = `${event.painter}-${event.source}`;
		let painter = this._activePainterInstances.get(sourceKey);

		if (!painter) {
			// Create a new instance of the same painter type
			const PainterCtor = originalPainter.constructor as PainterConstructor;
			painter = new PainterCtor(this._canvas);
			this._activePainterInstances.set(sourceKey, painter);
		}

		const size = event.size * this._unit;
		const x = event.x * this._unit;
		const y = event.y * this._unit;

		painter.SetForegroundColor(event.foregroundColor);
		painter.SetBackgroundColor(event.backgroundColor);
		painter.SetSize(size);

		switch (event.strokeState) {
			case StrokeState.Start:
				painter.StartStroke(x, y);
				break;
			case StrokeState.Stroke:
				painter.StrokeTo(x, y);
				break;
			case StrokeState.End:
				painter.EndStroke(x, y);
				// Clean up the painter instance after stroke ends
				this._activePainterInstances.delete(sourceKey);
				break;
			case StrokeState.Clear:
				this.clearCanvas(false);
				// Clear all active painter instances
				this._activePainterInstances.clear();
				break;
			default:
				return;
		}
	}

	Export(): void {
		const dataURL = this._canvas.toDataURL();
		const a = document.createElement("a");
		a.href = dataURL;
		a.download = `canvas-${Date.now()}.png`;
		a.click();
		a.remove();
	}
}
