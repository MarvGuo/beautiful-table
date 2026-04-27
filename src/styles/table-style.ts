export interface TableStyleData {
	headerRow: boolean;
	firstColumnHeader: boolean;
	striped: boolean;
	compact: boolean;
	borderRadius: number;
	columnWidths: string[];
	columnAlignments: TableColumnAlignment[];
}

export type TableHorizontalAlignment = "left" | "center" | "right";
export type TableVerticalAlignment = "top" | "middle" | "bottom";
export type TableAlignmentOption =
	| TableHorizontalAlignment
	| TableVerticalAlignment;

export interface TableColumnAlignment {
	horizontal: TableHorizontalAlignment | null;
	vertical: TableVerticalAlignment | null;
}

export interface TableSelection {
	stableId: string;
	key: string;
	filePath: string;
	tableIndex: number;
	lineStart: number;
	columnCount: number;
}

export interface TableBinding extends TableSelection {
	element: HTMLTableElement;
	mode: "reading" | "live-preview";
}

export const UNKNOWN_TABLE_LINE_START = -1;
export const MIN_COLUMN_WIDTH = 64;

export const DEFAULT_TABLE_STYLE: TableStyleData = {
	headerRow: true,
	firstColumnHeader: false,
	striped: true,
	compact: true,
	borderRadius: 8,
	columnWidths: [],
	columnAlignments: [],
};

export function buildDefaultColumnAlignment(): TableColumnAlignment {
	return {
		horizontal: "left",
		vertical: "top",
	};
}

export function buildLegacyTableKey(filePath: string, tableIndex: number): string {
	return `${filePath}::${tableIndex}`;
}

export function buildTableKey(
	filePath: string,
	lineStart: number,
	tableIndex: number,
): string {
	if (Number.isInteger(lineStart) && lineStart > UNKNOWN_TABLE_LINE_START) {
		return `${filePath}::line:${lineStart}`;
	}

	return `${filePath}::pending:${tableIndex}`;
}

export function normalizeTableStyle(style?: Partial<TableStyleData>): TableStyleData {
	return {
		headerRow: style?.headerRow ?? DEFAULT_TABLE_STYLE.headerRow,
		firstColumnHeader:
			style?.firstColumnHeader ?? DEFAULT_TABLE_STYLE.firstColumnHeader,
		striped: style?.striped ?? DEFAULT_TABLE_STYLE.striped,
		compact: style?.compact ?? DEFAULT_TABLE_STYLE.compact,
		borderRadius: Math.max(0, style?.borderRadius ?? DEFAULT_TABLE_STYLE.borderRadius),
		columnWidths: Array.isArray(style?.columnWidths)
			? style.columnWidths.map(normalizeColumnWidth)
			: [],
		columnAlignments: Array.isArray(style?.columnAlignments)
			? style.columnAlignments.map(normalizeColumnAlignment)
			: [],
	};
}

export function normalizeColumnAlignment(
	alignment?: Partial<TableColumnAlignment>,
): TableColumnAlignment {
	return {
		horizontal: isHorizontalAlignment(alignment?.horizontal)
			? alignment.horizontal
			: null,
		vertical: isVerticalAlignment(alignment?.vertical)
			? alignment.vertical
			: null,
	};
}

export function normalizeColumnWidth(rawValue: string | null | undefined): string {
	const trimmedValue = rawValue?.trim() ?? "";

	if (!trimmedValue) {
		return "";
	}

	const pixelMatch = trimmedValue.match(/^(\d+(?:\.\d+)?)\s*(?:px)?$/i);
	if (!pixelMatch) {
		return "";
	}

	const parsedValue = Number.parseFloat(pixelMatch[1] ?? "");
	if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
		return "";
	}

	return `${Math.round(parsedValue)}px`;
}

export function getColumnWidthInputValue(width: string | null | undefined): string {
	const normalizedWidth = normalizeColumnWidth(width);
	return normalizedWidth.endsWith("px") ? normalizedWidth.slice(0, -2) : "";
}

export function getTableColumnCount(tableEl: HTMLTableElement): number {
	return Math.max(
		...Array.from(tableEl.rows).map((row) => row.cells.length),
		0,
	);
}

export function getTableHeaderText(
	tableEl: HTMLTableElement,
	columnIndex: number,
): string {
	const headerRow = tableEl.tHead?.rows[0] ?? tableEl.rows[0];
	const headerCell = headerRow?.cells[columnIndex];
	const visibleText = headerCell?.innerText;

	return normalizeHeaderText(visibleText || headerCell?.textContent || "");
}

export function applyTableStyle(
	tableEl: HTMLTableElement,
	style: TableStyleData,
	isActive: boolean,
): void {
	ensureTableScrollContainer(tableEl);
	tableEl.addClass("beautiful-table-native");
	tableEl.toggleClass("is-beautiful-header-row", style.headerRow);
	tableEl.toggleClass("is-beautiful-no-header-row", !style.headerRow);
	tableEl.toggleClass("is-beautiful-header-column", style.firstColumnHeader);
	tableEl.toggleClass(
		"is-beautiful-tbody-header-row",
		style.headerRow && !hasTableHead(tableEl),
	);
	tableEl.toggleClass("is-beautiful-striped", style.striped);
	tableEl.toggleClass("is-beautiful-compact", style.compact);
	tableEl.toggleClass("is-beautiful-table-active", isActive);
	tableEl.setAttribute("data-beautiful-styled", "true");
	tableEl.style.setProperty("--beautiful-table-radius", `${style.borderRadius}px`);
	tableEl.style.tableLayout = hasCustomColumnWidths(style) ? "fixed" : "auto";

	applyColumnWidths(tableEl, style.columnWidths);
	applyColumnAlignments(tableEl, style.columnAlignments);
	updateTableScrollContainerState(tableEl);
	window.requestAnimationFrame(() => updateTableScrollContainerState(tableEl));
}

export function clearTableStyle(tableEl: HTMLTableElement): void {
	tableEl.removeClass(
		"beautiful-table-native",
		"is-beautiful-header-row",
		"is-beautiful-no-header-row",
		"is-beautiful-header-column",
		"is-beautiful-tbody-header-row",
		"is-beautiful-striped",
		"is-beautiful-compact",
		"is-beautiful-table-active",
	);
	tableEl.removeAttribute("data-beautiful-styled");
	tableEl.removeAttribute("data-beautiful-table-key");
	tableEl.style.removeProperty("--beautiful-table-radius");
	tableEl.style.removeProperty("table-layout");
	tableEl.style.removeProperty("width");
	tableEl.style.removeProperty("min-width");
	tableEl.style.removeProperty("max-width");

	const generatedColGroup = getGeneratedColGroup(tableEl);
	generatedColGroup?.remove();
	clearColumnAlignments(tableEl);
	unwrapTableScrollContainer(tableEl);
}

function hasCustomColumnWidths(style: TableStyleData): boolean {
	return style.columnWidths.some((value) => value.length > 0);
}

function hasTableHead(tableEl: HTMLTableElement): boolean {
	return (tableEl.tHead?.rows.length ?? 0) > 0;
}

function ensureTableScrollContainer(tableEl: HTMLTableElement): void {
	if (getTableScrollContainer(tableEl)) {
		return;
	}

	const wrappedElement = getTableScrollWrappedElement(tableEl);
	const parent = wrappedElement.parentElement;
	if (!parent) {
		return;
	}

	const scrollContainer = document.createElement("div");
	scrollContainer.className = "beautiful-table-scroll-container";
	parent.insertBefore(scrollContainer, wrappedElement);
	scrollContainer.append(wrappedElement);
}

function updateTableScrollContainerState(tableEl: HTMLTableElement): void {
	const scrollContainer = getTableScrollContainer(tableEl);
	if (!scrollContainer) {
		return;
	}

	const overflowMetrics = measureTableOverflowMetrics(tableEl, scrollContainer);
	scrollContainer.toggleClass(
		"is-beautiful-table-scrollable",
		overflowMetrics.isOverflowing,
	);
	if (overflowMetrics.isOverflowing) {
		scrollContainer.style.width = `${Math.floor(overflowMetrics.availableWidthPx)}px`;
		return;
	}

	scrollContainer.style.removeProperty("width");
}

function measureTableOverflowMetrics(
	tableEl: HTMLTableElement,
	scrollContainer: HTMLElement,
): {availableWidthPx: number; isOverflowing: boolean; tableWidthPx: number} {
	const tableWidthPx = measureTableVisualWidth(tableEl);
	const availableWidthPx = measureAvailableScrollWidth(tableEl, scrollContainer);
	const scrollOverflowPx = scrollContainer.scrollWidth - scrollContainer.clientWidth;
	const isOverflowing =
		(tableWidthPx > 0 && availableWidthPx > 0 && tableWidthPx > availableWidthPx + 0.25) ||
		scrollOverflowPx > 0.25;

	return {
		availableWidthPx,
		isOverflowing,
		tableWidthPx,
	};
}

function measureTableVisualWidth(tableEl: HTMLTableElement): number {
	const styleWidthPx = Number.parseFloat(tableEl.style.width);
	const rectWidthPx = tableEl.getBoundingClientRect().width;
	const scrollWidthPx = tableEl.scrollWidth;
	const clientWidthPx = tableEl.clientWidth;

	return Math.max(
		Number.isFinite(styleWidthPx) ? styleWidthPx : 0,
		Number.isFinite(rectWidthPx) ? rectWidthPx : 0,
		Number.isFinite(scrollWidthPx) ? scrollWidthPx : 0,
		Number.isFinite(clientWidthPx) ? clientWidthPx : 0,
	);
}

function measureAvailableScrollWidth(
	tableEl: HTMLTableElement,
	scrollContainer: HTMLElement,
): number {
	const containerCandidates = [
		tableEl.closest(".markdown-source-view.mod-cm6 .cm-content") as HTMLElement | null,
		tableEl.closest(".markdown-preview-sizer") as HTMLElement | null,
		tableEl.closest(".markdown-rendered") as HTMLElement | null,
		scrollContainer.parentElement,
	];
	const candidateWidths = containerCandidates
		.map((container) => measureElementWidth(container))
		.filter((width) => width > 0);

	return candidateWidths.length > 0 ? Math.min(...candidateWidths) : 0;
}

function measureElementWidth(element: HTMLElement | null): number {
	if (!element) {
		return 0;
	}

	const rectWidthPx = element.getBoundingClientRect().width;
	return Math.max(
		Number.isFinite(element.clientWidth) ? element.clientWidth : 0,
		Number.isFinite(rectWidthPx) ? rectWidthPx : 0,
	);
}

function getTableScrollWrappedElement(tableEl: HTMLTableElement): HTMLElement {
	const tableWrapper = tableEl.parentElement;
	if (
		tableWrapper?.classList.contains("table-wrapper") &&
		tableWrapper.closest(".cm-table-widget")
	) {
		return tableWrapper;
	}

	return tableEl;
}

function getTableScrollContainer(tableEl: HTMLTableElement): HTMLElement | null {
	const parent = tableEl.parentElement;
	if (parent?.classList.contains("beautiful-table-scroll-container")) {
		return parent;
	}

	if (
		parent?.classList.contains("table-wrapper") &&
		parent.parentElement?.classList.contains("beautiful-table-scroll-container")
	) {
		return parent.parentElement;
	}

	return null;
}

function unwrapTableScrollContainer(tableEl: HTMLTableElement): void {
	const scrollContainer = getTableScrollContainer(tableEl);
	if (!scrollContainer) {
		return;
	}

	const parent = scrollContainer.parentNode;
	if (!parent) {
		return;
	}

	const wrappedElement = getTableScrollWrappedElement(tableEl);
	parent.insertBefore(wrappedElement, scrollContainer);
	scrollContainer.remove();
}

function applyColumnWidths(
	tableEl: HTMLTableElement,
	columnWidths: string[],
): void {
	const columnCount = getTableColumnCount(tableEl);
	const hasWidths = columnWidths.some((width) => width.length > 0);
	const existingColGroup = getGeneratedColGroup(tableEl);

	if (!hasWidths || columnCount === 0) {
		existingColGroup?.remove();
		tableEl.style.removeProperty("width");
		tableEl.style.removeProperty("min-width");
		tableEl.style.removeProperty("max-width");
		return;
	}

	const colGroup = existingColGroup ?? createEl("colgroup");
	colGroup.empty();
	colGroup.setAttribute("data-beautiful-generated", "true");
	const effectiveWidths = Array.from({length: columnCount}, (_, columnIndex) =>
		normalizeColumnWidth(columnWidths[columnIndex]) || `${MIN_COLUMN_WIDTH}px`,
	);
	const tableWidth = effectiveWidths.reduce(
		(totalWidth, width) => totalWidth + getColumnWidthPixelValue(width),
		0,
	);

	tableEl.style.width = `${tableWidth}px`;
	tableEl.style.minWidth = `${tableWidth}px`;
	tableEl.style.maxWidth = "none";

	for (let columnIndex = 0; columnIndex < columnCount; columnIndex += 1) {
		const width = effectiveWidths[columnIndex] ?? `${MIN_COLUMN_WIDTH}px`;
		const colEl = colGroup.createEl("col");

		colEl.style.width = width;
		colEl.style.minWidth = width;
	}

	if (!existingColGroup) {
		tableEl.insertBefore(colGroup, tableEl.firstChild);
	}
}

function getColumnWidthPixelValue(width: string): number {
	const value = Number.parseInt(getColumnWidthInputValue(width), 10);
	return Number.isFinite(value) ? value : MIN_COLUMN_WIDTH;
}

function normalizeHeaderText(text: string): string {
	return text.replace(/\s+/g, " ").trim();
}

function applyColumnAlignments(
	tableEl: HTMLTableElement,
	columnAlignments: TableColumnAlignment[],
): void {
	clearColumnAlignments(tableEl);

	const columnCount = getTableColumnCount(tableEl);

	for (let columnIndex = 0; columnIndex < columnCount; columnIndex += 1) {
		const alignment = normalizeColumnAlignment(columnAlignments[columnIndex]);
		if (!alignment.horizontal && !alignment.vertical) {
			continue;
		}

		const cells = Array.from(
			tableEl.querySelectorAll(`tr > :nth-child(${columnIndex + 1})`),
		).filter((cell): cell is HTMLTableCellElement => cell instanceof HTMLTableCellElement);

		for (const cell of cells) {
			cell.dataset.beautifulHorizontalAlign = alignment.horizontal ?? "";
			cell.dataset.beautifulVerticalAlign = alignment.vertical ?? "";

			if (alignment.horizontal) {
				cell.style.setProperty("text-align", alignment.horizontal, "important");
			}

			if (alignment.vertical) {
				cell.style.setProperty("vertical-align", alignment.vertical, "important");
				cell.setAttribute("valign", alignment.vertical);
			}
		}
	}
}

function clearColumnAlignments(tableEl: HTMLTableElement): void {
	const cells = Array.from(tableEl.querySelectorAll("th, td")).filter(
		(cell): cell is HTMLTableCellElement => cell instanceof HTMLTableCellElement,
	);

	for (const cell of cells) {
		delete cell.dataset.beautifulHorizontalAlign;
		delete cell.dataset.beautifulVerticalAlign;
		cell.style.removeProperty("text-align");
		cell.style.removeProperty("vertical-align");
		cell.removeAttribute("valign");
	}
}

function getGeneratedColGroup(tableEl: HTMLTableElement): HTMLTableColElement | null {
	return (
		Array.from(tableEl.children).find(
			(child): child is HTMLTableColElement =>
				child instanceof HTMLTableColElement &&
				child.tagName === "COLGROUP" &&
				child.getAttribute("data-beautiful-generated") === "true",
		) ?? null
	);
}

function isHorizontalAlignment(
	value: TableColumnAlignment["horizontal"] | undefined,
): value is TableHorizontalAlignment {
	return value === "left" || value === "center" || value === "right";
}

function isVerticalAlignment(
	value: TableColumnAlignment["vertical"] | undefined,
): value is TableVerticalAlignment {
	return value === "top" || value === "middle" || value === "bottom";
}
