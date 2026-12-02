import { defineConfig } from "vitest/config"

export default defineConfig({
	test: {
		globals: true,
		expect: {
			requireAssertions: true,
		},
		coverage: {
			provider: "v8",
			reporter: ["text", "json-summary"],
			include: ["src/**/*.{ts,tsx}"],
			exclude: [
				"src/main.tsx",
				"src/vite-env.d.ts",
				"src/test/**",
				"src/**/*.test.{ts,tsx}",
			],
		},
	},
})
