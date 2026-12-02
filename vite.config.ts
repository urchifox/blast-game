import { defineConfig } from "vitest/config"
import autoprefixer from "autoprefixer"

export default defineConfig({
	base: "/blast-game/",
	server: {
		port: 5173,
	},
	css: {
		postcss: {
			plugins: [autoprefixer()],
		},
	},
	test: {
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
