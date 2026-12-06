import { html, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { createRef, type Ref, ref } from "lit/directives/ref.js";
import { CanvasBoard } from "../lib/board";
import { BrushPainter } from "../lib/brush";
import { EraserPainter } from "../lib/eraser";
import { MQTTTransport } from "../lib/mqtt_transport";
import { PaintBucketPainter } from "../lib/paint_bucket";
import { PencilPainter } from "../lib/pencil";
import { SprayPainter } from "../lib/spray";
import type { IBoard, IPainter, ITransport, PaintEvent } from "../lib/types";
import { TailwindElement } from "./tailwind";
import "./color-palette.element";
import "./toolbox.element";
import "./toolbox-button.element";
import "./analytics.element";
import "./size-button.element";
import "./qr.element";
import "iconify-icon";

interface PainterButton {
	name: string;
	label: string;
	icon: string;
	painter: IPainter;
}

interface Point {
	x: number;
	y: number;
}

@customElement("app-board")
export class Board extends TailwindElement {
	private static readonly LOGICAL_WIDTH = 800;
	private static readonly LOGICAL_HEIGHT = 600;
	private static readonly MIN_SCALE = 0.5;
	private static readonly MAX_SCALE = 5;

	@property({ type: Number })
	width = 600;

	@property({ type: Number })
	height = 400;

	@property({ type: String, attribute: "transport-url" })
	transportURL = "";

	@state()
	clientID = "";

	@state()
	board: IBoard | null = null;

	@state()
	transport: ITransport<PaintEvent> | null = null;

	private stageRef: Ref<HTMLDivElement> = createRef();
	private canvasRef: Ref<HTMLCanvasElement> = createRef();
	private containerRef: Ref<HTMLDivElement> = createRef();
	private qrDialogRef: Ref<HTMLDialogElement> = createRef();

	@state()
	activeTool = "pencil";

	@state()
	strokeSize = 1;

	@state()
	showShareToolbar = false;

	@state()
	shareID = "";

	@state()
	private scale = 1;

	@state()
	private offsetX = 0;

	@state()
	private offsetY = 0;

	@state()
	showQRDialog = false;

	@state()
	copied = false;

	@state()
	painters: PainterButton[] = [];

	@state()
	isPanningMode = false;

	@state()
	isTransportConnected = false;

	private isDragging = false;
	private dragPointerId: number | null = null;
	private lastX = 0;
	private lastY = 0;
	private activeTouchPointers = new Map<number, Point>();
	private pinchStartDistance = 0;
	private lastPinchMidpoint: Point | null = null;
	private copyTimeoutId: number | null = null;

	private get isViewTransformed(): boolean {
		return (
			Math.abs(this.scale - 1) > 0.01 ||
			Math.abs(this.offsetX) > 1 ||
			Math.abs(this.offsetY) > 1
		);
	}

	private applyZoomAtPoint(newScale: number, clientX: number, clientY: number) {
		const clampedScale = Math.min(
			Math.max(newScale, Board.MIN_SCALE),
			Board.MAX_SCALE,
		);
		const rect = this.containerRef.value?.getBoundingClientRect();

		if (rect && this.scale > 0) {
			const originX = clientX - rect.left;
			const originY = clientY - rect.top;
			const ratio = clampedScale / this.scale;

			this.offsetX += originX * (1 - ratio);
			this.offsetY += originY * (1 - ratio);
			this.scale = clampedScale;
		}
	}

	private readonly onWheel = (e: WheelEvent) => {
		// Support wheel zoom in panning mode and trackpad pinch-to-zoom (ctrlKey) anytime
		if (this.isPanningMode || e.ctrlKey) {
			e.preventDefault();
			const zoomFactor = e.ctrlKey ? -e.deltaY * 0.01 : -e.deltaY * 0.001;
			this.applyZoomAtPoint(this.scale + zoomFactor, e.clientX, e.clientY);
		}
	};

	private readonly onStagePointerDown = (e: PointerEvent) => {
		if (e.pointerType === "touch") {
			this.activeTouchPointers.set(e.pointerId, {
				x: e.clientX,
				y: e.clientY,
			});

			// Two-finger pinch-zoom + two-finger pan works anytime (even in draw mode)
			if (this.activeTouchPointers.size === 2) {
				this.board?.CancelStroke();
				this.isDragging = false;
				this.dragPointerId = null;

				const [p1, p2] = Array.from(this.activeTouchPointers.values());
				this.pinchStartDistance = Math.hypot(p1.x - p2.x, p1.y - p2.y);
				this.lastPinchMidpoint = {
					x: (p1.x + p2.x) / 2,
					y: (p1.y + p2.y) / 2,
				};
				return;
			}
		}

		if (this.isPanningMode && this.activeTouchPointers.size <= 1) {
			this.isDragging = true;
			this.dragPointerId = e.pointerId;
			this.lastX = e.clientX;
			this.lastY = e.clientY;
			try {
				this.stageRef.value?.setPointerCapture(e.pointerId);
			} catch {
				// Ignore synthetic events without active pointer capture
			}
		}
	};

	private readonly onStagePointerMove = (e: PointerEvent) => {
		if (
			e.pointerType === "touch" &&
			this.activeTouchPointers.has(e.pointerId)
		) {
			this.activeTouchPointers.set(e.pointerId, {
				x: e.clientX,
				y: e.clientY,
			});

			if (this.activeTouchPointers.size === 2) {
				const [p1, p2] = Array.from(this.activeTouchPointers.values());
				const currentDistance = Math.hypot(p1.x - p2.x, p1.y - p2.y);
				const midpoint = {
					x: (p1.x + p2.x) / 2,
					y: (p1.y + p2.y) / 2,
				};

				if (this.lastPinchMidpoint) {
					this.offsetX += midpoint.x - this.lastPinchMidpoint.x;
					this.offsetY += midpoint.y - this.lastPinchMidpoint.y;
				}

				if (this.pinchStartDistance > 0 && currentDistance > 0) {
					const scaleRatio = currentDistance / this.pinchStartDistance;
					this.applyZoomAtPoint(
						this.scale * scaleRatio,
						midpoint.x,
						midpoint.y,
					);
				}

				this.pinchStartDistance = currentDistance;
				this.lastPinchMidpoint = midpoint;
				return;
			}
		}

		if (
			this.isPanningMode &&
			this.isDragging &&
			this.dragPointerId === e.pointerId
		) {
			this.offsetX += e.clientX - this.lastX;
			this.offsetY += e.clientY - this.lastY;
			this.lastX = e.clientX;
			this.lastY = e.clientY;
		}
	};

	private readonly onStagePointerUpOrCancel = (e: PointerEvent) => {
		if (e.pointerType === "touch") {
			this.activeTouchPointers.delete(e.pointerId);
			if (this.activeTouchPointers.size < 2) {
				this.pinchStartDistance = 0;
				this.lastPinchMidpoint = null;
			}
		}

		if (this.dragPointerId === e.pointerId) {
			this.isDragging = false;
			this.dragPointerId = null;
			if (this.stageRef.value?.hasPointerCapture?.(e.pointerId)) {
				this.stageRef.value.releasePointerCapture(e.pointerId);
			}
		}
	};

	private openQRDialog() {
		this.showQRDialog = true;
		this.updateComplete.then(() => {
			const dialog = this.qrDialogRef.value;
			if (dialog && !dialog.open) {
				dialog.showModal();
			}
		});
	}

	private closeQRDialog() {
		const dialog = this.qrDialogRef.value;
		if (dialog?.open) {
			dialog.close();
		}
		this.showQRDialog = false;
	}

	private handleQRDialogClick(event: MouseEvent) {
		const dialog = this.qrDialogRef.value;
		if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;
		if (event.target !== dialog) return;

		const rect = dialog.getBoundingClientRect();
		const isInside =
			rect.top <= event.clientY &&
			event.clientY <= rect.top + rect.height &&
			rect.left <= event.clientX &&
			event.clientX <= rect.left + rect.width;

		if (!isInside) {
			dialog.close();
		}
	}

	private resetView() {
		this.scale = 1;
		this.offsetX = 0;
		this.offsetY = 0;
	}

	private renderQRDialog(): TemplateResult {
		return html`
			<dialog
				${ref(this.qrDialogRef)}
				closedby="any"
				aria-labelledby="qr-dialog-title"
				@close=${() => {
					this.showQRDialog = false;
				}}
				@click=${this.handleQRDialogClick}
				class="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-xl bg-white p-5 text-slate-900 shadow-xl"
			>
				<div class="flex justify-between items-center mb-4 gap-2">
					<h3 id="qr-dialog-title" class="text-lg font-semibold">
						Scan QR Code to Join Board
					</h3>
					<button
						type="button"
						aria-label="Close QR dialog"
						@click=${() => this.closeQRDialog()}
						class="touch-target inline-flex items-center justify-center rounded-full text-gray-500 hover:text-gray-700 hover:bg-slate-100 cursor-pointer shrink-0"
					>
						<iconify-icon
							icon="mdi:close"
							aria-hidden="true"
							class="text-xl"
						></iconify-icon>
					</button>
				</div>
				<div class="flex justify-center overflow-hidden">
					<qr-code .text=${window.location.href}></qr-code>
				</div>
			</dialog>
		`;
	}

	renderShareToolbar(): TemplateResult {
		return html`
			<app-toolbox>
				<span
					class="min-w-0 max-w-[55vw] sm:max-w-sm truncate text-sm text-slate-600 px-1"
				>
					${window.location.href}
				</span>
				<toolbox-group>
					<toolbox-button
						label="Show QR code"
						@click=${() => this.openQRDialog()}
					>
						<iconify-icon
							icon="mdi:qrcode"
							aria-hidden="true"
							class="text-lg"
						></iconify-icon>
					</toolbox-button>
					<toolbox-button
						label=${this.copied ? "Link copied" : "Copy share link"}
						@click=${() => this.copyToClipboard(window.location.href)}
					>
						<iconify-icon
							icon=${this.copied ? "mdi:check" : "mdi:content-copy"}
							aria-hidden="true"
							class="text-lg"
						></iconify-icon>
					</toolbox-button>
				</toolbox-group>
			</app-toolbox>
		`;
	}

	override render() {
		const shareToolbar = this.showShareToolbar ? this.renderShareToolbar() : "";
		const qrDialog = this.showQRDialog ? this.renderQRDialog() : "";

		return html`
		<div class="board-surface relative h-dvh overflow-hidden">
			<div
				${ref(this.stageRef)}
				class="${this.isPanningMode ? "cursor-move" : "cursor-default"} absolute inset-0 flex items-center justify-center overflow-hidden touch-none"
			>
				<div
					${ref(this.containerRef)}
					class="flex justify-center bg-slate-400 shadow-lg"
					style="transform: translate(${this.offsetX}px, ${this.offsetY}px) scale(${this.scale})"
				>
					<canvas ${ref(this.canvasRef)} class="block touch-none"></canvas>
				</div>
			</div>

			<div
				class="pointer-events-none fixed top-0 inset-x-0 z-10 flex justify-center px-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
			>
				<div
					class="pointer-events-auto max-w-full backdrop-blur-none lg:backdrop-blur-sm bg-white/85 p-1.5 sm:p-2 rounded-xl shadow-lg"
				>
					<app-toolbox>
						<toolbox-group class="right-0">
							<toolbox-button
								label="Clear board"
								@click=${() => this.clearBoard()}
							>
								<iconify-icon
									icon="mdi:refresh"
									aria-hidden="true"
									class="text-lg"
								></iconify-icon>
							</toolbox-button>
							<toolbox-button
								label="Download board as PNG"
								@click=${() => this.exportBoard()}
							>
								<iconify-icon
									icon="mdi:download"
									aria-hidden="true"
									class="text-lg"
								></iconify-icon>
							</toolbox-button>
							<toolbox-button
								label="Share board"
								?active=${this.showShareToolbar}
								@click=${() => {
									this.showShareToolbar = !this.showShareToolbar;
								}}
							>
								<iconify-icon
									icon="mdi:share-variant"
									aria-hidden="true"
									class="text-lg"
								></iconify-icon>
							</toolbox-button>
							${
								this.isViewTransformed
									? html`
								<toolbox-button
									label="Reset zoom and pan"
									@click=${() => this.resetView()}
								>
									<iconify-icon
										icon="mdi:fit-to-screen"
										aria-hidden="true"
										class="text-lg"
									></iconify-icon>
								</toolbox-button>
							`
									: ""
							}
						</toolbox-group>
					</app-toolbox>
					${shareToolbar}
				</div>
			</div>

			<div
				class="fixed left-[max(0.5rem,env(safe-area-inset-left))] sm:left-4 top-1/2 -translate-y-1/2 z-10"
			>
				<div
					class="max-h-[calc(100dvh-12rem)] overflow-y-auto custom-scrollbar backdrop-blur-none lg:backdrop-blur-sm bg-white/85 p-1.5 sm:p-2 rounded-xl shadow-lg"
				>
					<app-toolbox orientation="vertical">
						<toolbox-group orientation="vertical">
							${this.painters.map(
								(painter) => html`
								<toolbox-button
									label=${painter.label}
									?active=${!this.isPanningMode && this.activeTool === painter.name}
									@click=${() => this.changePainter(painter.name)}
								>
									<iconify-icon
										icon=${painter.icon}
										aria-hidden="true"
										class="text-lg"
									></iconify-icon>
								</toolbox-button>
							`,
							)}
							<toolbox-button
								label="Pan and zoom canvas"
								?active=${this.isPanningMode}
								@click=${() => this.togglePanningMode()}
							>
								<iconify-icon
									icon="mdi:pan"
									aria-hidden="true"
									class="text-lg"
								></iconify-icon>
							</toolbox-button>
							<size-button
								.size=${this.strokeSize}
								@size-change=${this.handleSizeChange}
							>
							</size-button>
						</toolbox-group>
					</app-toolbox>
				</div>
			</div>

			<div
				class="pointer-events-none fixed bottom-0 inset-x-0 z-10 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
			>
				<div
					class="pointer-events-auto max-w-full backdrop-blur-none lg:backdrop-blur-sm bg-white/85 p-1.5 sm:p-2 rounded-xl shadow-lg"
				>
					<color-palette @color-change=${this.handleColorChange}></color-palette>
				</div>
			</div>

			<div
				class="fixed inset-0 bg-black/50 flex items-center justify-center z-50 ${this.isTransportConnected ? "hidden" : ""}"
			>
				<div class="bg-white p-6 rounded-xl shadow-xl text-slate-900">
					<span class="text-lg font-semibold">Connecting to board...</span>
				</div>
			</div>

			${qrDialog}
			<analytics-wrapper></analytics-wrapper>
		</div>
		`;
	}

	private togglePanningMode() {
		this.isPanningMode = !this.isPanningMode;
		this.board?.SetPanningMode(this.isPanningMode);
	}

	private handleSizeChange(e: CustomEvent<number>) {
		this.strokeSize = e.detail;
	}

	private clearBoard() {
		this.board?.Clear();
	}

	private exportBoard() {
		this.board?.Export();
	}

	private generateUniqueID(): string {
		if (
			typeof crypto !== "undefined" &&
			typeof crypto.randomUUID === "function"
		) {
			return crypto.randomUUID().replaceAll("-", "");
		}
		return (
			Math.random().toString(36).substring(2, 15) +
			Math.random().toString(36).substring(2, 15)
		);
	}

	private changePainter(name: string) {
		if (this.isPanningMode) {
			this.togglePanningMode();
		}

		this.activeTool = name;
		this.board?.SetActivePainter(name);
	}

	private handleColorChange(e: CustomEvent<string>) {
		this.board?.ChangeForegroundColor(e.detail);
	}

	private initBoard() {
		const canvas = this.canvasRef.value;
		if (canvas) {
			canvas.width = Board.LOGICAL_WIDTH;
			canvas.height = Board.LOGICAL_HEIGHT;

			const board = new CanvasBoard(canvas, this.clientID);
			board.ChangeBackgroundColor("#ffffff");
			board.OnPaint = (event: PaintEvent) => {
				event.source = this.clientID;
				this.transport?.Send(event);
			};

			this.board = board;
		}
	}

	private registerPainter(name: string, label: string, painter: IPainter) {
		this.painters = [
			...this.painters,
			{
				name,
				label,
				icon: `mdi:${name}`,
				painter,
			},
		];

		if (this.board && this.canvasRef.value) {
			this.board.RegisterPainter(name, painter);
		}
	}

	private registerPainters() {
		if (this.board && this.canvasRef.value) {
			this.registerPainter(
				"pencil",
				"Pencil tool",
				new PencilPainter(this.canvasRef.value),
			);
			this.registerPainter(
				"brush",
				"Brush tool",
				new BrushPainter(this.canvasRef.value),
			);
			this.registerPainter(
				"spray",
				"Spray tool",
				new SprayPainter(this.canvasRef.value),
			);
			this.registerPainter(
				"paint",
				"Paint bucket fill tool",
				new PaintBucketPainter(this.canvasRef.value),
			);
			this.registerPainter(
				"eraser",
				"Eraser tool",
				new EraserPainter(this.canvasRef.value),
			);
		}

		if (this.board) {
			this.activeTool = "pencil";
			this.board.SetActivePainter("pencil");
		}
	}

	protected override onWindowResized(): void {
		if (this.isLgAndUp) {
			this.width = Board.LOGICAL_WIDTH;
			this.height = Board.LOGICAL_HEIGHT;
		} else {
			const maxWidthByViewport = Math.max(240, this.screenWidth - 120);
			const maxWidthByHeight = Math.max(
				220,
				((this.screenHeight - 170) * 4) / 3,
			);
			this.width = Math.min(maxWidthByViewport, maxWidthByHeight);
			this.height = (3 / 4) * this.width;
		}

		// Resize only the CSS display dimensions so the 800x600 backing bitmap
		// is never cleared or degraded across portrait/landscape rotations.
		this.board?.SetDisplaySize(this.width, this.height);
	}

	override updated(values: PropertyValues) {
		if (values.has("strokeSize") && this.board) {
			this.board.SetStrokeSize(this.strokeSize);
		}
	}

	override firstUpdated() {
		this.clientID = this.generateUniqueID();
		this.initBoard();
		this.registerPainters();
		this.initShareID();
		this.initTransport();
		this.onWindowResized();

		const stage = this.stageRef.value;
		if (stage) {
			stage.addEventListener("wheel", this.onWheel, { passive: false });
			stage.addEventListener("pointerdown", this.onStagePointerDown);
			stage.addEventListener("pointermove", this.onStagePointerMove);
			stage.addEventListener("pointerup", this.onStagePointerUpOrCancel);
			stage.addEventListener("pointercancel", this.onStagePointerUpOrCancel);
		}
	}

	override disconnectedCallback(): void {
		const stage = this.stageRef.value;
		if (stage) {
			stage.removeEventListener("wheel", this.onWheel);
			stage.removeEventListener("pointerdown", this.onStagePointerDown);
			stage.removeEventListener("pointermove", this.onStagePointerMove);
			stage.removeEventListener("pointerup", this.onStagePointerUpOrCancel);
			stage.removeEventListener("pointercancel", this.onStagePointerUpOrCancel);
		}

		if (this.copyTimeoutId !== null) {
			window.clearTimeout(this.copyTimeoutId);
			this.copyTimeoutId = null;
		}

		this.activeTouchPointers.clear();
		this.board?.Destroy();
		this.transport?.Disconnect();

		super.disconnectedCallback();
	}

	private initTransport() {
		if (!this.transportURL) {
			this.isTransportConnected = true;
			return;
		}

		this.transport = new MQTTTransport<PaintEvent>(
			this.transportURL,
			this.shareID,
		);
		this.transport.Connect();
		this.transport.OnReceive = (data: PaintEvent) => {
			if (this.board && data.source !== this.clientID) {
				this.board.ApplyPaint?.(data);
			}
		};
		this.transport.OnConnected = () => {
			this.isTransportConnected = true;
		};
		this.transport.OnDisconnected = () => {
			this.isTransportConnected = false;
		};
	}

	private initShareID() {
		// load share id from url
		const url = new URL(window.location.href);
		const shareID = url.searchParams.get("share");
		if (shareID) {
			this.shareID = shareID;
		} else {
			this.shareID = this.generateUniqueID();
			url.searchParams.set("share", this.shareID);
			window.history.pushState({}, "", url.toString());
		}
	}

	private copyToClipboard(text: string): Promise<void> {
		if (!navigator.clipboard) {
			console.error("Clipboard API not available");
			return Promise.reject(new Error("Clipboard API not available"));
		}

		return navigator.clipboard
			.writeText(text)
			.then(() => {
				this.copied = true;
				if (this.copyTimeoutId !== null) {
					window.clearTimeout(this.copyTimeoutId);
				}
				this.copyTimeoutId = window.setTimeout(() => {
					this.copied = false;
					this.copyTimeoutId = null;
				}, 1500);
			})
			.catch((err) => {
				console.error("Failed to copy text: ", err);
			});
	}
}
