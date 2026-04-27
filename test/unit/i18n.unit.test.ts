import {describe, expect, it} from "vitest";
import {translate} from "../../src/shared/i18n";

describe("i18n", () => {
	it("renders translated strings with interpolation", () => {
		expect(
			translate("zh", "sidebarMeta", {
				filePath: "Beautiful Table.md",
				tableNumber: 2,
			}),
		).toBe("Beautiful Table.md · 表格 2");

		expect(
			translate("en", "columnLabel", {
				columnNumber: 3,
			}),
		).toBe("Column 3");
	});

	it("returns plain template strings when no variables are provided", () => {
		expect(translate("en", "openSidebarCommand")).toBe("Open table style sidebar");
		expect(translate("zh", "tableMathOptimizationName")).toBe("公式优化");
	});
});
