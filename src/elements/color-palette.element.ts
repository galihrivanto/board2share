import { html } from "lit";
import { customElement, property } from "lit/decorators.js";
import { TailwindElement } from "./tailwind";
import "iconify-icon";

const msPaintPalette = {
	black: "#000000",
	white: "#FFFFFF",
	red: "#FF0000",
	lime: "#00FF00",
	blue: "#0000FF",
	yellow: "#FFFF00",
	cyan: "#00FFFF",
	magenta: "#FF00FF",
	gray: "#808080",
	silver: "#C0C0C0",
	maroon: "#800000",
	olive: "#808000",
	green: "#008000",
	purple: "#800080",
	teal: "#008080",
	navy: "#000080",
};

@customElement("color-palette")
export class ColorPaletteElement extends TailwindElement {
	private readonly STORAGE_KEY = "color-palette";

	@property({ type: Number })
	width = 600;

	@property({ type: String })
	color = msPaintPalette.black;

	@property({ type: Array })
	colors: string[] = this.loadColors();

	private loadColors(): string[] {
		try {
			const colors = localStorage.getItem(this.STORAGE_KEY);
			if (colors) {
				const parsed = JSON.parse(colors);
				if (Array.isArray(parsed) && parsed.length > 0) {
					return parsed;
				}
			}
		} catch {
			// Fallback to default palette if storage is unavailable or corrupted
		}

		return Object.values(msPaintPalette);
	}

	private saveColors() {
		try {
			localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.colors));
		} catch {
			// Ignore storage quota / privacy mode errors
		}
	}

	private handleColorChange(color: string) {
		this.color = color;
		this.dispatchEvent(
			new CustomEvent<string>("color-change", {
				detail: color,
			}),
		);
	}

	private handleRemoveColor(colorToRemove: string) {
		if (this.colors.length > 1) {
			// Prevent removing all colors
			this.colors = this.colors.filter((color) => color !== colorToRemove);
			this.saveColors();
			if (this.color === colorToRemove) {
				this.handleColorChange(this.colors[0]);
			}
		}
	}

	protected override onWindowResized(): void {
		if (this.isLgAndUp) {
			this.width = 800;
		} else {
			this.width = Math.max(240, this.screenWidth - 48);
		}
	}

	override firstUpdated() {
		this.onWindowResized();
	}

	override render() {
		return html`
			<div
				class="relative w-full max-w-[min(800px,calc(100vw-2rem))]"
				style="width: min(${this.width}px, calc(100vw - 2rem))"
			>
				<div
					role="region"
					aria-label="Color palette"
					tabindex="0"
					class="flex gap-2 overflow-x-auto py-2 px-1.5 touch-pan-x custom-scrollbar"
				>
					${this.colors.map(
						(color) => html`
						<div class="relative group shrink-0">
							<button
								type="button"
								aria-label="Select color ${color}"
								aria-pressed=${this.color === color ? "true" : "false"}
								class="touch-target rounded-full w-9 h-9 [@media(pointer:coarse)]:w-11 [@media(pointer:coarse)]:h-11 border-2 cursor-pointer transition-transform active:scale-95 ${
									this.color === color
										? "border-blue-500 ring-2 ring-blue-300"
										: "border-slate-300"
								}"
								style="background-color: ${color}"
								@click=${() => this.handleColorChange(color)}
							></button>
							${
								this.colors.length > 1
									? html`
								<button
									type="button"
									aria-label="Remove color ${color}"
									class="absolute -top-1.5 -right-1.5 bg-red-500 text-white rounded-full w-5 h-5 [@media(pointer:coarse)]:w-6 [@media(pointer:coarse)]:h-6 flex items-center justify-center text-xs cursor-pointer transition-opacity ${
										this.color === color
											? "opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
											: "opacity-0 group-hover:opacity-100"
									}"
									@click=${() => this.handleRemoveColor(color)}
								>×</button>
							`
									: ""
							}
						</div>
					`,
					)}
					<div class="relative shrink-0">
						<input
							type="color"
							aria-label="Add custom color"
							class="touch-target rounded-full w-9 h-9 [@media(pointer:coarse)]:w-11 [@media(pointer:coarse)]:h-11 border-2 border-slate-300 opacity-0 absolute inset-0 cursor-pointer"
							@change=${(e: Event) => {
								const newColor = (e.target as HTMLInputElement).value;
								if (!this.colors.includes(newColor)) {
									this.colors = [...this.colors, newColor];
									this.saveColors();
								}
								this.handleColorChange(newColor);
							}}
						/>
						<div class="touch-target rounded-full w-9 h-9 [@media(pointer:coarse)]:w-11 [@media(pointer:coarse)]:h-11 border-2 border-slate-300 flex items-center justify-center bg-white">
							<iconify-icon
								icon="mdi:plus"
								aria-hidden="true"
								class="text-slate-500 text-lg"
							></iconify-icon>
						</div>
					</div>
				</div>
			</div>
		`;
	}
}
