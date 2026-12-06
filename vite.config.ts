import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
	plugins: [tailwindcss()],
	build: {
		outDir: "dist",
	},
	test: {
		environment: "happy-dom",
		include: ["src/**/*.test.ts"],
	},
});
