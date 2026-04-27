import {describe, expect, it} from "vitest";
import {
	getAtomicSegments,
	getLongestAtomicLength,
	getVisualLength,
	getWrapFriendlyLength,
	isNumericLike,
	looksLikeCodePathOrUrl,
	looksLikeDateLike,
	looksLikeUrl,
	normalizeText,
} from "../../src/styles/cell-text-metrics";

describe("cell text metrics", () => {
	it("normalizes whitespace before measuring cell text", () => {
		expect(normalizeText("  foo\tbar\n\nbaz  ")).toBe("foo bar baz");
	});

	it("counts wide characters as two visual units", () => {
		expect(getVisualLength("A表1")).toBe(4);
		expect(getVisualLength("A\tB")).toBe(6);
	});

	it("keeps numeric values atomic", () => {
		expect(isNumericLike("32")).toBe(true);
		expect(isNumericLike("-12.5%")).toBe(true);
		expect(getAtomicSegments("2024")).toEqual(["2024"]);
	});

	it("splits path-like text into smaller atomic segments", () => {
		const text = "/Users/qiming/Desktop/plugs/beautiful-table/src/styles/column-widths.ts";

		expect(looksLikeCodePathOrUrl(text)).toBe(true);
		expect(getAtomicSegments(text)).toContain("beautiful");
		expect(getAtomicSegments(text)).toContain("widths");
		expect(getLongestAtomicLength(text)).toBeLessThan(getVisualLength(text));
	});

	it("splits prose on punctuation, spaces, and CJK characters", () => {
		expect(getAtomicSegments("备注说明：hello world")).toEqual([
			"备",
			"注",
			"说",
			"明",
			"hello",
			"world",
		]);
	});

	it("calculates wrap-friendly length between longest atom and full text", () => {
		const text = "many short words should wrap nicely";
		const longestAtomLength = getLongestAtomicLength(text);
		const wrapFriendlyLength = getWrapFriendlyLength(text, longestAtomLength);

		expect(wrapFriendlyLength).toBeGreaterThan(longestAtomLength);
		expect(wrapFriendlyLength).toBeLessThan(getVisualLength(text));
	});

	it("classifies urls and date-like values", () => {
		expect(looksLikeUrl("https://example.com/path")).toBe(true);
		expect(looksLikeUrl("www.example.com")).toBe(true);
		expect(looksLikeDateLike("2026-04-26")).toBe(true);
		expect(looksLikeDateLike("2026/04/26 09:30")).toBe(true);
	});
});
