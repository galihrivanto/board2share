import { LitElement, unsafeCSS } from "lit";

import style from "./tailwind.global.css?inline";

const tailwindElement = unsafeCSS(style);

const BREAKPOINTS = {
	sm: 640,
	md: 768,
	lg: 1024,
	xl: 1280,
	"2xl": 1536,
};

export function TailwindElementStyled(componentStyle?: unknown) {
	return class extends LitElement {
		static styles = componentStyle
			? [tailwindElement, unsafeCSS(componentStyle)]
			: [tailwindElement];

		private readonly handleResize = () => this.updateLayout();

		protected onWindowResized(): void {}

		private get xsQuery(): MediaQueryList {
			return window.matchMedia(`(max-width: ${BREAKPOINTS.sm}px)`);
		}

		protected get isXs(): boolean {
			return this.xsQuery.matches;
		}

		private get smQuery(): MediaQueryList {
			return window.matchMedia(
				`(min-width: ${BREAKPOINTS.sm}px) and (max-width: ${BREAKPOINTS.md}px)`,
			);
		}

		protected get isSm(): boolean {
			return this.smQuery.matches;
		}

		private get smAndDownQuery(): MediaQueryList {
			return window.matchMedia(`(max-width: ${BREAKPOINTS.md}px)`);
		}

		protected get isSmAndDown(): boolean {
			return this.smAndDownQuery.matches;
		}

		protected get isSmAndUp(): boolean {
			return !this.isXs;
		}

		private get mdQuery(): MediaQueryList {
			return window.matchMedia(
				`(min-width: ${BREAKPOINTS.md}px) and (max-width: ${BREAKPOINTS.lg}px)`,
			);
		}

		protected get isMd(): boolean {
			return this.mdQuery.matches;
		}

		private get mdAndDownQuery(): MediaQueryList {
			return window.matchMedia(`(max-width: ${BREAKPOINTS.lg}px)`);
		}

		protected get isMdAndDown(): boolean {
			return this.mdAndDownQuery.matches;
		}

		protected get isMdAndUp(): boolean {
			return !this.isMdAndDown || this.isMd;
		}

		private get lgQuery(): MediaQueryList {
			return window.matchMedia(
				`(min-width: ${BREAKPOINTS.lg}px) and (max-width: ${BREAKPOINTS.xl}px)`,
			);
		}

		protected get isLg(): boolean {
			return this.lgQuery.matches;
		}

		private get lgAndDownQuery(): MediaQueryList {
			return window.matchMedia(`(max-width: ${BREAKPOINTS.xl}px)`);
		}

		protected get isLgAndDown(): boolean {
			return this.lgAndDownQuery.matches;
		}

		protected get isLgAndUp(): boolean {
			return !this.isLgAndDown || this.isLg;
		}

		private get xlQuery(): MediaQueryList {
			return window.matchMedia(`(min-width: ${BREAKPOINTS.xl}px)`);
		}

		protected get isXl(): boolean {
			return this.xlQuery.matches;
		}

		protected get isMobile(): boolean {
			return this.isSmAndDown;
		}

		protected get screen(): Screen {
			return window.screen;
		}

		protected get isLandscape(): boolean {
			const orientationType = this.screen?.orientation?.type;
			if (orientationType) {
				return orientationType.includes("landscape");
			}
			return this.screenWidth >= this.screenHeight;
		}

		protected get isPortrait(): boolean {
			const orientationType = this.screen?.orientation?.type;
			if (orientationType) {
				return orientationType.includes("portrait");
			}
			return this.screenHeight > this.screenWidth;
		}

		protected get screenRatio(): number {
			return this.screenHeight === 0 ? 1 : this.screenWidth / this.screenHeight;
		}

		protected screenWidth: number = window.innerWidth;
		protected screenHeight: number = window.innerHeight;

		override connectedCallback() {
			super.connectedCallback();
			window.addEventListener("resize", this.handleResize);
			window.screen?.orientation?.addEventListener?.(
				"change",
				this.handleResize,
			);
			this.updateLayout();
		}

		override disconnectedCallback() {
			window.removeEventListener("resize", this.handleResize);
			window.screen?.orientation?.removeEventListener?.(
				"change",
				this.handleResize,
			);
			super.disconnectedCallback();
		}

		updateLayout() {
			this.screenWidth = window.innerWidth;
			this.screenHeight = window.innerHeight;

			this.onWindowResized();
		}
	};
}

export const TailwindElement = TailwindElementStyled();
