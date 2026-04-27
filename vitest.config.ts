import {fileURLToPath} from "node:url";
import {configDefaults, defineConfig} from "vitest/config";

export default defineConfig({
	resolve: {
		alias: {
			obsidian: fileURLToPath(
				new URL("./test/mocks/obsidian.ts", import.meta.url),
			),
		},
	},
	test: {
		exclude: [...configDefaults.exclude, "test/e2e/**"],
	},
});
