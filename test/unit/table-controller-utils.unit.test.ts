import {describe, expect, it} from "vitest";
import {
	arraysEqual,
	buildColumnIndexMap,
	countNonEmptyLabels,
	moveColumnArray,
	normalizeColumnSignatureText,
	remapColumnArray,
} from "../../src/core/table-controller-utils";

describe("table-controller-utils", () => {
	it("maps duplicate column signatures in order", () => {
		expect(buildColumnIndexMap(["name", "note", "name"], ["name", "name", "note"])).toEqual([
			0,
			2,
			1,
		]);
		expect(buildColumnIndexMap(["name"], ["missing"])).toBeNull();
	});

	it("remaps and moves column arrays with fallback values", () => {
		expect(remapColumnArray(["A"], [0, 2, 1], "")).toEqual(["A", "", ""]);
		expect(moveColumnArray(["A", "B"], 4, 0, 2, "")).toEqual(["B", "", "A", ""]);
	});

	it("compares and normalizes label helpers", () => {
		expect(arraysEqual(["A", "B"], ["A", "B"])).toBe(true);
		expect(arraysEqual(["A"], ["B"])).toBe(false);
		expect(countNonEmptyLabels(["", " Name ", "   ", "Task"])).toBe(2);
		expect(normalizeColumnSignatureText("  A   long\tlabel  ")).toBe("A long label");
	});
});
