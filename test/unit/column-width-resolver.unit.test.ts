import {describe, expect, it} from "vitest";
import {resolveColumnWidths} from "../../src/styles/column-width-resolver";

function sum(values: number[]): number {
	return values.reduce((total, value) => total + value, 0);
}

describe("column width resolver", () => {
	it("keeps compact tables content-sized when there is extra available width", () => {
		const widths = resolveColumnWidths({
			availableWidthPx: 720,
			desiredWidthsPx: [80, 76],
			maxWidthsPx: [160, 160],
			minWidthsPx: [64, 64],
			weights: [1, 1],
		});

		expect(widths).toEqual([80, 76]);
		expect(sum(widths)).toBeLessThan(180);
	});

	it("distributes constrained width by weights without exceeding available width", () => {
		const widths = resolveColumnWidths({
			availableWidthPx: 360,
			desiredWidthsPx: [160, 300, 160],
			maxWidthsPx: [260, 420, 260],
			minWidthsPx: [64, 64, 64],
			weights: [1, 4, 1],
		});

		expect(sum(widths)).toBe(360);
		expect(widths[1]).toBeGreaterThan(widths[0]);
		expect(widths[1]).toBeGreaterThan(widths[2]);
		expect(Math.min(...widths)).toBeGreaterThan(64);
	});

	it("smooths extreme neighboring ratios without changing total resolved width", () => {
		const widths = resolveColumnWidths({
			availableWidthPx: 720,
			desiredWidthsPx: [64, 300, 64],
			maxWidthsPx: [64, 400, 64],
			minWidthsPx: [64, 64, 64],
			weights: [1, 5, 1],
		});
		const largestWidth = Math.max(...widths);
		const smallestWidth = Math.min(...widths);

		expect(widths[1]).toBeLessThan(252);
		expect(widths[0]).toBeGreaterThan(64);
		expect(widths[2]).toBeGreaterThan(64);
		expect(sum(widths)).toBeLessThanOrEqual(720);
		expect(largestWidth / smallestWidth).toBeLessThan(3);
	});
});
