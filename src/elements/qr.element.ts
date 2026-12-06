import { GradientType, QRCode } from "@galihrivanto/fancy-qr";
import { html, type PropertyValues } from "lit";
import { customElement, property } from "lit/decorators.js";
import { createRef, type Ref, ref } from "lit/directives/ref.js";
import { TailwindElement } from "./tailwind";

@customElement("qr-code")
export class QRCodeElement extends TailwindElement {
	@property({ type: String })
	text = "";

	private qr: QRCode | null = null;
	container: Ref<HTMLElement> = createRef();

	private initQRCode() {
		if (!this.container.value) return;

		try {
			this.qr = new QRCode(360);
			this.qr.attachTo(this.container.value);
			this.qr.setText(this.text);

			// Apply QR code styling
			const gradientStyle = {
				type: GradientType.Radial,
				from: "red",
				to: "blue",
			};

			this.qr.setOuterFinder({
				shape: "OuterFinder.Drop",
				fill: gradientStyle,
			});

			this.qr.setInnerFinder({
				shape: "InnerFinder.Drop",
				fill: gradientStyle,
			});

			this.qr.setData({
				shape: "Data.Circle",
				fill: gradientStyle,
			});
		} catch (error) {
			console.error("Failed to initialize QR code:", error);
		}
	}

	override updated(changedProperties: PropertyValues) {
		super.updated(changedProperties);

		if (changedProperties.has("text") && this.qr) {
			try {
				this.qr.setText(this.text);
			} catch (error) {
				console.error("Failed to update QR code text:", error);
			}
		}
	}

	override render() {
		return html`
			<div
				${ref(this.container)}
				class="w-full h-full flex items-center justify-center [&_canvas]:max-w-full [&_canvas]:h-auto [&_svg]:max-w-full [&_svg]:h-auto"
			></div>
		`;
	}

	override firstUpdated() {
		this.initQRCode();
	}

	override disconnectedCallback() {
		this.qr = null;
		super.disconnectedCallback();
	}
}
