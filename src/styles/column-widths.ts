import {MIN_COLUMN_WIDTH, getTableColumnCount} from "./table-style";
import {
	measureEmbeddedContentWidth,
	measureMathContentWidth,
	measureResponsiveEmbeddedContentWidth,
} from "./fixed-content-metrics";
import {
	removeTransientMeasurementElements,
	withoutObsidianTransientTableClasses,
} from "./transient-measurement-filter";
import {resolveColumnWidths} from "./column-width-resolver";
import {
	getLongestAtomicLength,
	getVisualLength,
	getWrapFriendlyLength,
	isNumericLike,
	looksLikeCodePathOrUrl,
	looksLikeDateLike,
	looksLikeUrl,
	normalizeText,
} from "./cell-text-metrics";

const DEFAULT_VISUAL_UNIT_PX = 8;
const DEFAULT_HORIZONTAL_SPACING_PX = 32;
const MIN_TEXT_PADDING_UNITS = 2;
const DESIRED_WIDTH_PERCENTILE = 0.8;

type CellContentKind =
	| "empty"
	| "text"
	| "number"
	| "code"
	| "url"
	| "math"
	| "media"
	| "mixed";

interface CellWidthProfile {
	kind: CellContentKind;
	normalizedText: string;
	visualLength: number;
	longestAtomLength: number;
	wrapFriendlyLength: number;
	fixedContentWidthPx: number;
	horizontalSpacingPx: number;
	minWidthPx: number;
	preferredWidthPx: number;
	maxWidthPx: number;
	weight: number;
}

interface ColumnWidthMetrics {
	minWidthPx: number;
	desiredWidthPx: number;
	maxWidthPx: number;
	weight: number;
}

let textMeasureCanvas: HTMLCanvasElement | null = null;

export function buildBestFitColumnWidths(tableEl: HTMLTableElement): string[] {
	return withoutObsidianTransientTableClasses(tableEl, () =>
		buildBestFitColumnWidthsFromStableDom(tableEl),
	);
}

function buildBestFitColumnWidthsFromStableDom(tableEl: HTMLTableElement): string[] {
	const columnCount = getTableColumnCount(tableEl);
	if (columnCount === 0) {
		return [];
	}

	const visualUnitPx = getVisualUnitWidth(tableEl);
	const availableWidthPx = getAvailableTableWidth(tableEl, columnCount);
	const columnMetrics = Array.from({length: columnCount}, (_, columnIndex) =>
		analyzeColumn(tableEl, columnIndex, visualUnitPx),
	);
	const minWidthsPx = columnMetrics.map((column) => roundWidth(column.minWidthPx));
	const desiredWidthsPx = columnMetrics.map((column) =>
		roundWidth(Math.max(column.minWidthPx, column.desiredWidthPx)),
	);
	const resolvedWidthsPx = resolveColumnWidths({
		availableWidthPx,
		desiredWidthsPx,
		maxWidthsPx: columnMetrics.map((column) => roundWidth(column.maxWidthPx)),
		minWidthsPx,
		weights: columnMetrics.map((column) => column.weight),
	});

	return resolvedWidthsPx.map((width) => `${width}px`);
}

function analyzeColumn(
	tableEl: HTMLTableElement,
	columnIndex: number,
	visualUnitPx: number,
): ColumnWidthMetrics {
	const cells = getCellsInColumn(tableEl, columnIndex);
	const cellProfiles = cells.map((cell) => analyzeCell(cell, visualUnitPx));
	const nonEmptyCellProfiles = cellProfiles.filter((cell) =>
		cell.kind !== "empty",
	);
	const headerCell = (tableEl.tHead?.rows[0] ?? tableEl.rows[0])?.cells[columnIndex];
	const headerText = headerCell instanceof HTMLTableCellElement
		? getCellMeasurementText(headerCell)
		: "";
	const minContentLength = Math.max(
		...cellProfiles.map((cell) => cell.longestAtomLength + MIN_TEXT_PADDING_UNITS),
		0,
	);
	const preferredLengths = nonEmptyCellProfiles
		.map((cell) => cell.wrapFriendlyLength + MIN_TEXT_PADDING_UNITS)
		.filter((length) => length > 0);
	const averageLength = average(nonEmptyCellProfiles.map((cell) => cell.visualLength));
	const headerLength = getVisualLength(headerText) + MIN_TEXT_PADDING_UNITS;
	const desiredContentLength = Math.max(
		minContentLength,
		headerLength,
		getPercentile(preferredLengths, DESIRED_WIDTH_PERCENTILE),
		Math.ceil(averageLength * 0.9) + MIN_TEXT_PADDING_UNITS,
	);
	const horizontalSpacingPx = Math.max(
		...cellProfiles.map((cell) => cell.horizontalSpacingPx),
		DEFAULT_HORIZONTAL_SPACING_PX,
	);
	const minWidthPx = Math.max(
		MIN_COLUMN_WIDTH,
		...cellProfiles.map((cell) => cell.minWidthPx),
	);
	const desiredWidthPx = Math.max(
		minWidthPx,
		...cellProfiles.map((cell) => cell.preferredWidthPx),
		unitsToPixels(desiredContentLength, visualUnitPx) + average(
			cellProfiles.map((cell) => cell.fixedContentWidthPx),
		) + horizontalSpacingPx,
	);
	const maxWidthPx = Math.max(
		minWidthPx,
		...cellProfiles.map((cell) => cell.maxWidthPx),
	);
	const density = getDensity(nonEmptyCellProfiles.map((cell) => cell.normalizedText));
	const importance = getImportanceFactor(headerText, columnIndex, nonEmptyCellProfiles);
	const contentWeight = getColumnContentWeight(nonEmptyCellProfiles);
	const widthDemand = Math.max(desiredContentLength - minContentLength, 1);
	const weight = Math.max(
		0.2,
		widthDemand *
		Math.max(averageLength, 1) *
		(0.45 + density * 0.55) *
		importance *
		contentWeight,
	);

	return {
		minWidthPx,
		desiredWidthPx,
		maxWidthPx,
		weight,
	};
}

function analyzeCell(
	cell: HTMLTableCellElement,
	visualUnitPx: number,
): CellWidthProfile {
	const style = window.getComputedStyle(cell);
	const normalizedText = getCellMeasurementText(cell);
	const visualLength = getVisualLength(normalizedText);
	const longestAtomLength = getLongestAtomicLength(normalizedText);
	const rawWrapFriendlyLength = getWrapFriendlyLength(normalizedText, longestAtomLength);
	const mathWidthPx = measureMathContentWidth(cell);
	const embeddedContentWidthPx = measureEmbeddedContentWidth(cell);
	const responsiveEmbeddedContentWidthPx =
		measureResponsiveEmbeddedContentWidth(cell);
	const fixedContentWidthPx = mathWidthPx + embeddedContentWidthPx;
	const horizontalSpacingPx =
		parseCssPixelValue(style.paddingLeft) +
		parseCssPixelValue(style.paddingRight) +
		parseCssPixelValue(style.borderLeftWidth) +
		parseCssPixelValue(style.borderRightWidth);
	const resolvedHorizontalSpacingPx = horizontalSpacingPx > 0
		? horizontalSpacingPx
		: DEFAULT_HORIZONTAL_SPACING_PX;
	const kind = classifyCellContent(
		normalizedText,
		mathWidthPx,
		Math.max(embeddedContentWidthPx, responsiveEmbeddedContentWidthPx),
	);
	const wrapFriendlyLength = getContentWrapFriendlyLength(
		kind,
		rawWrapFriendlyLength,
		longestAtomLength,
	);
	const minWidthPx =
		unitsToPixels(longestAtomLength + MIN_TEXT_PADDING_UNITS, visualUnitPx) +
		fixedContentWidthPx +
		resolvedHorizontalSpacingPx;
	const preferredWidthPx =
		unitsToPixels(wrapFriendlyLength + MIN_TEXT_PADDING_UNITS, visualUnitPx) +
		fixedContentWidthPx +
		responsiveEmbeddedContentWidthPx +
		resolvedHorizontalSpacingPx;

	return {
		kind,
		normalizedText,
		visualLength,
		longestAtomLength,
		wrapFriendlyLength,
		fixedContentWidthPx,
		horizontalSpacingPx: resolvedHorizontalSpacingPx,
		minWidthPx,
		preferredWidthPx,
		maxWidthPx: getCellMaxWidthPx(
			kind,
			visualLength,
			preferredWidthPx,
			fixedContentWidthPx,
			resolvedHorizontalSpacingPx,
			visualUnitPx,
		),
		weight: getCellContentWeight(kind),
	};
}

function classifyCellContent(
	normalizedText: string,
	mathWidthPx: number,
	embeddedContentWidthPx: number,
): CellContentKind {
	const hasText = normalizedText.length > 0;
	const hasMath = mathWidthPx > 0;
	const hasMedia = embeddedContentWidthPx > 0;
	const fixedKindCount = (hasMath ? 1 : 0) + (hasMedia ? 1 : 0);

	if (!hasText && fixedKindCount === 0) {
		return "empty";
	}

	if ((hasText ? 1 : 0) + fixedKindCount > 1) {
		return "mixed";
	}

	if (hasMath) {
		return "math";
	}

	if (hasMedia) {
		return "media";
	}

	if (isNumericLike(normalizedText) || looksLikeDateLike(normalizedText)) {
		return "number";
	}

	if (looksLikeUrl(normalizedText)) {
		return "url";
	}

	if (looksLikeCodePathOrUrl(normalizedText)) {
		return "code";
	}

	return "text";
}

function getCellMaxWidthPx(
	kind: CellContentKind,
	visualLength: number,
	preferredWidthPx: number,
	fixedContentWidthPx: number,
	horizontalSpacingPx: number,
	visualUnitPx: number,
): number {
	const fullTextWidthPx =
		unitsToPixels(visualLength + MIN_TEXT_PADDING_UNITS, visualUnitPx) +
		fixedContentWidthPx +
		horizontalSpacingPx;

	switch (kind) {
		case "empty":
			return MIN_COLUMN_WIDTH;
		case "number":
			return Math.max(preferredWidthPx, MIN_COLUMN_WIDTH * 1.6);
		case "url":
		case "code":
			return Math.max(
				preferredWidthPx,
				Math.min(fullTextWidthPx * 0.45, preferredWidthPx * 1.15),
			);
		case "math":
		case "media":
			return Math.max(preferredWidthPx, fixedContentWidthPx + horizontalSpacingPx);
		case "mixed":
			return Math.max(preferredWidthPx, fullTextWidthPx * 0.9);
		case "text":
		default:
			return Math.max(preferredWidthPx, fullTextWidthPx);
	}
}

function getContentWrapFriendlyLength(
	kind: CellContentKind,
	rawWrapFriendlyLength: number,
	longestAtomLength: number,
): number {
	switch (kind) {
		case "empty":
		case "math":
		case "media":
			return longestAtomLength;
		case "number":
			return longestAtomLength;
		case "url":
		case "code":
			return Math.max(
				longestAtomLength + 4,
				Math.ceil(rawWrapFriendlyLength * 0.72),
			);
		case "mixed":
			return Math.max(
				longestAtomLength,
				Math.ceil(rawWrapFriendlyLength * 0.9),
			);
		case "text":
		default:
			return rawWrapFriendlyLength;
	}
}

function getColumnContentWeight(cellProfiles: CellWidthProfile[]): number {
	if (cellProfiles.length === 0) {
		return 0.5;
	}

	return average(cellProfiles.map((cell) => cell.weight));
}

function getCellContentWeight(kind: CellContentKind): number {
	switch (kind) {
		case "empty":
			return 0.45;
		case "number":
			return 0.72;
		case "url":
		case "code":
			return 0.9;
		case "math":
		case "media":
			return 1.05;
		case "mixed":
			return 1.15;
		case "text":
		default:
			return 1;
	}
}

function getAvailableTableWidth(
	tableEl: HTMLTableElement,
	columnCount: number,
): number {
	const containerCandidates = [
		tableEl.closest(".markdown-source-view.mod-cm6 .cm-content") as HTMLElement | null,
		tableEl.closest(".markdown-preview-sizer") as HTMLElement | null,
		tableEl.closest(".markdown-rendered") as HTMLElement | null,
		tableEl.parentElement,
	];
	const containerWidthPx = containerCandidates
		.map((container) => measureContainerWidth(container))
		.find((width) => width > 0);
	const fallbackWidthPx = tableEl.getBoundingClientRect().width || window.innerWidth * 0.72;

	return roundWidth(
		Math.max(
			containerWidthPx ?? fallbackWidthPx,
			MIN_COLUMN_WIDTH * Math.max(columnCount, 1),
		),
	);
}

function measureContainerWidth(container: HTMLElement | null): number {
	if (!container) {
		return 0;
	}

	return container.clientWidth || container.getBoundingClientRect().width || 0;
}

function getVisualUnitWidth(tableEl: HTMLTableElement): number {
	const sampleCell = tableEl.querySelector("th, td");
	if (!(sampleCell instanceof HTMLTableCellElement)) {
		return DEFAULT_VISUAL_UNIT_PX;
	}

	const context = getTextMeasureContext();
	const style = window.getComputedStyle(sampleCell);
	if (!context) {
		return DEFAULT_VISUAL_UNIT_PX;
	}

	context.font = [
		style.fontStyle,
		style.fontVariant,
		style.fontWeight,
		style.fontSize,
		style.fontFamily,
	].join(" ");

	const sampleText = "abcdefghijklmnopqrstuvwxyz0123456789";
	const sampleWidthPx = context.measureText(sampleText).width;

	return sampleWidthPx > 0
		? Math.max(6, sampleWidthPx / sampleText.length)
		: DEFAULT_VISUAL_UNIT_PX;
}

function unitsToPixels(units: number, visualUnitPx: number): number {
	return units * visualUnitPx;
}

function getCellMeasurementText(cell: HTMLTableCellElement): string {
	const measurementRoot = cell.cloneNode(true);
	if (!(measurementRoot instanceof HTMLElement)) {
		return normalizeText(cell.textContent ?? "");
	}

	removeTransientMeasurementElements(measurementRoot);

	for (const mathElement of Array.from(measurementRoot.querySelectorAll("mjx-container, .math"))) {
		mathElement.remove();
	}

	return normalizeText(measurementRoot.textContent ?? "");
}

function getCellsInColumn(
	tableEl: HTMLTableElement,
	columnIndex: number,
): HTMLTableCellElement[] {
	return Array.from(
		tableEl.querySelectorAll(`tr > :nth-child(${columnIndex + 1})`),
	).filter((cell): cell is HTMLTableCellElement => cell instanceof HTMLTableCellElement);
}

function getDensity(values: string[]): number {
	const normalizedValues = values.filter((value) => value.length > 0);
	if (normalizedValues.length === 0) {
		return 0;
	}

	return new Set(normalizedValues).size / normalizedValues.length;
}

function getImportanceFactor(
	headerText: string,
	columnIndex: number,
	cellProfiles: CellWidthProfile[],
): number {
	const normalizedHeaderText = headerText.toLowerCase();

	if (
		/(name|title|subject|description|content|summary|remark|remarks|note|notes|示例|名称|标题|描述|内容|说明|备注|姓名|结果)/i.test(
			normalizedHeaderText,
		)
	) {
		return 1.45;
	}

	if (
		/(id|no\.?|index|status|code|date|time|level|type|priority|编号|序号|状态|时间|日期|类型|等级)/i.test(
			normalizedHeaderText,
		)
	) {
		return 0.8;
	}

	const numericRatio = cellProfiles.length > 0
		? cellProfiles.filter((cell) => cell.kind === "number").length / cellProfiles.length
		: 0;

	if (numericRatio >= 0.8) {
		return 0.85;
	}

	return columnIndex === 0 ? 1.15 : 1;
}

function getTextMeasureContext(): CanvasRenderingContext2D | null {
	textMeasureCanvas ??= document.createElement("canvas");
	return textMeasureCanvas.getContext("2d");
}

function parseCssPixelValue(rawValue: string): number {
	const parsedValue = Number.parseFloat(rawValue);
	return Number.isFinite(parsedValue) ? parsedValue : 0;
}

function getPercentile(values: number[], percentile: number): number {
	if (values.length === 0) {
		return 0;
	}

	const sortedValues = [...values].sort((left, right) => left - right);
	const index = Math.min(
		sortedValues.length - 1,
		Math.max(0, Math.ceil(sortedValues.length * percentile) - 1),
	);

	return sortedValues[index] ?? 0;
}

function average(values: number[]): number {
	return values.length > 0 ? sum(values) / values.length : 0;
}

function sum(values: number[]): number {
	return values.reduce((total, value) => total + value, 0);
}

function roundWidth(width: number): number {
	return Math.max(MIN_COLUMN_WIDTH, Math.round(width));
}
