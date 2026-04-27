import {defineConfig, devices} from "@playwright/test";

export default defineConfig({
	testDir: "./test/e2e",
	outputDir: "./output/playwright-results",
	fullyParallel: true,
	reporter: [["list"], ["html", {outputFolder: "output/playwright-report", open: "never"}]],
	use: {
		...devices["Desktop Chrome"],
		screenshot: "only-on-failure",
		trace: "retain-on-failure",
	},
	projects: [
		{
			name: "chromium",
			use: {...devices["Desktop Chrome"]},
		},
	],
});
