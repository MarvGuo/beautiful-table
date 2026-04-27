import type {Component} from "obsidian";
import type {CreateTableSelectionOptions} from "../core/table-controller";
import {UNKNOWN_TABLE_LINE_START} from "../styles/table-style";
import type {TableSelection} from "../styles/table-style";
import type {TableBinding} from "../styles/table-style";

export interface ReadingModeTableMatch {
	element: HTMLTableElement;
	tableIndex: number;
	lineStart: number;
	columnCount: number;
}

export interface ReadingModeBindingController {
	getColumnCount(tableEl: HTMLTableElement): number;
	getPreferredStableIdForRuntimeTable?(
		filePath: string,
		lineStart: number,
		tableIndex: number,
		columnCount?: number,
	): string | null;
	createTableSelection(
		filePath: string,
		tableIndex: number,
		lineStart: number,
		columnCount: number,
		tableEl: HTMLTableElement,
		options?: CreateTableSelectionOptions,
	): TableSelection;
	prestyleTableElement?(tableEl: HTMLTableElement, stableId: string): void;
	bindTableElement(
		owner: Component,
		tableEl: HTMLTableElement,
		binding: TableBinding,
	): void;
	unbindTableElement(tableEl: HTMLTableElement): void;
}

export interface ActiveReadingModeSyncContext {
	owner: Component;
	controller: ReadingModeBindingController;
	viewMode: string | null;
	filePath: string | null;
	renderedRoot: ParentNode | null;
	tableLineStarts: number[];
	visibleTables: Set<HTMLTableElement>;
}

export function getRenderedTableIndex(sourceTable: HTMLTableElement): number | null {
	const renderedRoot = sourceTable.closest(".markdown-rendered");
	if (!(renderedRoot instanceof HTMLElement)) {
		return null;
	}

	const tables = getRenderedTables(renderedRoot);
	const tableIndex = tables.indexOf(sourceTable);

	return tableIndex >= 0 ? tableIndex : null;
}

export function getRenderedTables(root: ParentNode): HTMLTableElement[] {
	return Array.from(root.querySelectorAll("table")).filter(
		(table): table is HTMLTableElement => table instanceof HTMLTableElement,
	);
}

export function collectRenderedReadingModeTables(
	root: ParentNode,
	tableLineStarts: number[],
	getColumnCount: (tableEl: HTMLTableElement) => number,
): ReadingModeTableMatch[] {
	return getRenderedTables(root).map((tableEl, tableIndex) => ({
		element: tableEl,
		tableIndex,
		lineStart: tableLineStarts[tableIndex] ?? UNKNOWN_TABLE_LINE_START,
		columnCount: getColumnCount(tableEl),
	}));
}

export function prestyleRenderedReadingModeTables(
	root: ParentNode,
	filePath: string,
	tableLineStarts: number[],
	controller: Pick<
		ReadingModeBindingController,
		| "createTableSelection"
		| "getColumnCount"
		| "getPreferredStableIdForRuntimeTable"
		| "prestyleTableElement"
	>,
): void {
	if (!controller.prestyleTableElement) {
		return;
	}

	const reservedStableIds = new Set<string>();
	getRenderedTables(root).forEach((tableEl, tableIndex) => {
		if (tableEl.hasAttribute("data-beautiful-styled")) {
			return;
		}

		const lineStart = tableLineStarts[tableIndex] ?? UNKNOWN_TABLE_LINE_START;
		const selection = controller.createTableSelection(
			filePath,
			tableIndex,
			lineStart,
			controller.getColumnCount(tableEl),
			tableEl,
			{
				reservedStableIds,
				preferredStableId: controller.getPreferredStableIdForRuntimeTable?.(
					filePath,
					lineStart,
					tableIndex,
					controller.getColumnCount(tableEl),
				) ?? undefined,
			},
		);
		reservedStableIds.add(selection.stableId);
		controller.prestyleTableElement?.(
			tableEl,
			selection.stableId,
		);
	});
}

export function syncActiveReadingModeTables(
	context: ActiveReadingModeSyncContext,
): Set<HTMLTableElement> {
	const {
		owner,
		controller,
		viewMode,
		filePath,
		renderedRoot,
		tableLineStarts,
		visibleTables,
	} = context;

	if (viewMode !== "preview" || !filePath || !renderedRoot) {
		for (const tableEl of visibleTables) {
			controller.unbindTableElement(tableEl);
		}

		return new Set<HTMLTableElement>();
	}

	return syncRenderedReadingModeTables(
		owner,
		controller,
		renderedRoot,
		filePath,
		tableLineStarts,
		visibleTables,
	);
}

export function syncRenderedReadingModeTables(
	owner: Component,
	controller: ReadingModeBindingController,
	root: ParentNode,
	filePath: string,
	tableLineStarts: number[],
	previousTables: Set<HTMLTableElement>,
): Set<HTMLTableElement> {
	const seenTables = new Set<HTMLTableElement>();
	const reservedStableIds = new Set<string>();
	const matches = collectRenderedReadingModeTables(
		root,
		tableLineStarts,
		(tableEl) => controller.getColumnCount(tableEl),
	);

	for (const match of matches) {
		seenTables.add(match.element);
		const selection = controller.createTableSelection(
			filePath,
			match.tableIndex,
			match.lineStart,
			match.columnCount,
			match.element,
			{
				reservedStableIds,
				preferredStableId: controller.getPreferredStableIdForRuntimeTable?.(
					filePath,
					match.lineStart,
					match.tableIndex,
					match.columnCount,
				) ?? undefined,
			},
		);
		reservedStableIds.add(selection.stableId);
		controller.bindTableElement(owner, match.element, {
			...selection,
			element: match.element,
			mode: "reading",
		});
	}

	for (const tableEl of previousTables) {
		if (!seenTables.has(tableEl)) {
			controller.unbindTableElement(tableEl);
		}
	}

	return seenTables;
}
