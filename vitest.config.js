import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		environment: "node",
		include: ["test/**/*.test.js"],
		restoreMocks: true,
		unstubGlobals: true
	}
});
