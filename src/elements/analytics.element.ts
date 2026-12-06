import { inject } from "@vercel/analytics";

export class AnalyticsWrapper extends HTMLElement {
	connectedCallback() {
		try {
			inject();
		} catch (error) {
			console.error("Failed to initialize Vercel Analytics:", error);
		}
	}
}

customElements.define("analytics-wrapper", AnalyticsWrapper);
