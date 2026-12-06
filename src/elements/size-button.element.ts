import { html } from "lit";
import { customElement, property } from "lit/decorators.js";
import { createRef, type Ref, ref } from "lit/directives/ref.js";
import { TailwindElement } from "./tailwind";
import "./toolbox-button.element";

@customElement("size-button")
export class SizeButton extends TailwindElement {
	@property({ type: Number })
	size = 1;

	@property({ type: Boolean })
	active = false;

	private dialogRef: Ref<HTMLDialogElement> = createRef();

	private openDialog() {
		const dialog = this.dialogRef.value;
		if (dialog && !dialog.open) {
			dialog.showModal();
		}
	}

	private closeDialog() {
		const dialog = this.dialogRef.value;
		if (dialog?.open) {
			dialog.close();
		}
	}

	private handleDialogClick(event: MouseEvent) {
		const dialog = this.dialogRef.value;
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

	override render() {
		const previewDiameter = Math.max(4, this.size * 4);

		return html`
			<toolbox-button
				label="Adjust stroke size (${this.size})"
				?active=${this.active}
				@click=${() => this.openDialog()}
			>
				<span class="text-sm font-bold">${this.size}</span>
			</toolbox-button>

			<dialog
				${ref(this.dialogRef)}
				closedby="any"
				aria-labelledby="stroke-size-title"
				@click=${this.handleDialogClick}
				class="m-auto w-[min(20rem,calc(100vw-2rem))] rounded-xl bg-white p-5 text-slate-900 shadow-xl"
			>
				<div class="flex justify-between items-center mb-4">
					<h3 id="stroke-size-title" class="text-lg font-semibold">
						Adjust Stroke Size
					</h3>
					<button
						type="button"
						aria-label="Close stroke size dialog"
						@click=${() => this.closeDialog()}
						class="touch-target inline-flex items-center justify-center rounded-full text-gray-500 hover:text-gray-700 hover:bg-slate-100 cursor-pointer"
					>
						<iconify-icon
							icon="mdi:close"
							aria-hidden="true"
							class="text-xl"
						></iconify-icon>
					</button>
				</div>
				<div class="flex flex-col items-center gap-4">
					<div class="h-12 flex items-center justify-center">
						<span
							class="rounded-full bg-slate-900 inline-block"
							style="width: ${previewDiameter}px; height: ${previewDiameter}px"
						></span>
					</div>
					<input
						type="range"
						aria-label="Stroke size"
						min="1"
						max="10"
						.value=${String(this.size)}
						@input=${this.handleChange}
						class="w-full h-10 touch-pan-x accent-blue-700 cursor-pointer"
					/>
					<span class="px-3 py-1 bg-slate-100 rounded-sm font-medium">
						${this.size}
					</span>
				</div>
			</dialog>
		`;
	}

	private handleChange(e: Event) {
		this.size = Number.parseInt((e.target as HTMLInputElement).value, 10);
		this.dispatchEvent(
			new CustomEvent("size-change", {
				bubbles: true,
				composed: true,
				detail: this.size,
			}),
		);
		e.stopPropagation();
	}
}
