// @vitest-environment jsdom

import {beforeEach, describe, expect, it} from "vitest";
import {
	measureEmbeddedContentWidth,
	measureMathContentWidth,
} from "../../src/styles/fixed-content-metrics";

function createCell(): HTMLTableCellElement {
	const table = document.createElement("table");
	const row = table.insertRow();
	const cell = row.insertCell();
	document.body.append(table);
	return cell;
}

function mockElementRectWidth(element: HTMLElement, width: number): void {
	element.getBoundingClientRect = () =>
		({
			width,
			height: 32,
			top: 0,
			left: 0,
			right: width,
			bottom: 32,
			x: 0,
			y: 0,
			toJSON: () => ({}),
		}) as DOMRect;
}

beforeEach(() => {
	document.body.innerHTML = "";
});

describe("fixed content metrics", () => {
	it("measures nested MathJax only once when .math wraps mjx-container", () => {
		const cell = createCell();
		const mathWrapper = document.createElement("span");
		const mathContainer = document.createElement("mjx-container");
		const mathInner = document.createElement("mjx-mtable");
		mathWrapper.className = "math math-block";
		mathInner.style.minWidth = "10.5em";
		mathContainer.append(mathInner);
		mathWrapper.append(mathContainer);
		cell.append(mathWrapper);

		expect(measureMathContentWidth(cell)).toBe(168);
	});

	it("converts intrinsic MathJax em min-width into pixels", () => {
		const cell = createCell();
		const mathContainer = document.createElement("mjx-container");
		const mathInner = document.createElement("mjx-mtable");
		mathInner.style.minWidth = "8em";
		mathContainer.append(mathInner);
		cell.append(mathContainer);

		expect(measureMathContentWidth(cell)).toBe(128);
	});

	it("falls back to rendered MathJax width when no intrinsic width exists", () => {
		const cell = createCell();
		const mathContainer = document.createElement("mjx-container");
		mockElementRectWidth(mathContainer, 144);
		cell.append(mathContainer);

		expect(measureMathContentWidth(cell)).toBe(144);
	});

	it("uses embedded media width attributes as fixed content demand", () => {
		const cell = createCell();
		const smallImage = document.createElement("img");
		const largeImage = document.createElement("img");
		smallImage.setAttribute("width", "120");
		largeImage.setAttribute("width", "180");
		cell.append(smallImage, largeImage);

		expect(measureEmbeddedContentWidth(cell)).toBe(180);
	});

	it("ignores media inside MathJax when measuring embedded content", () => {
		const cell = createCell();
		const mathWrapper = document.createElement("span");
		const mathImage = document.createElement("img");
		const normalImage = document.createElement("img");
		mathWrapper.className = "math math-block";
		mathImage.setAttribute("width", "320");
		normalImage.setAttribute("width", "160");
		mathWrapper.append(mathImage);
		cell.append(mathWrapper, normalImage);

		expect(measureEmbeddedContentWidth(cell)).toBe(160);
	});
});
