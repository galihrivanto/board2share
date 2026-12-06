import { html } from "lit";
import { customElement, property } from "lit/decorators.js";
import { ifDefined } from "lit/directives/if-defined.js";
import { TailwindElement } from "./tailwind";

@customElement("toolbox-button")
export class ToolboxButton extends TailwindElement {
	@property({ type: Boolean })
	active = false;

	@property({ type: String })
	label?: string;

	override render() {
		return html`
			<button
				type="button"
				aria-label=${ifDefined(this.label)}
				aria-pressed=${this.active ? "true" : "false"}
				@click=${this.handleClick}
				class="touch-target cursor-pointer text-blue-700 hover:bg-blue-700 hover:text-white active:bg-blue-800 active:text-white focus:ring-4 focus:outline-none focus:ring-blue-300 font-medium rounded-full text-sm p-2.5 text-center inline-flex items-center justify-center dark:border-blue-500 dark:text-blue-500 dark:hover:text-white dark:focus:ring-blue-800 dark:hover:bg-blue-500 ${this.active ? "bg-blue-700 text-white" : ""}"
			>
				<slot></slot>
			</button>
		`;
	}

	private handleClick(e: Event) {
		this.dispatchEvent(new CustomEvent("click", { bubbles: false }));
		e.preventDefault();
		e.stopPropagation();
	}
}
