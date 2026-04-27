import type {Text} from "@codemirror/state";
import type {Component} from "obsidian";
import {buildMarkdownTableContextAnchor} from "../identity/table-context-anchor";
import type {CreateTableSelectionOptions} from "../core/table-controller";
import {getMarkdownTableBlockAtLine} from "../markdown/markdown-table";
import {getMarkdownTableBlocks} from "../markdown/markdown-table";
import type {MarkdownTableBlock} from "../markdown/markdown-table";
import type {TableBinding} from "../styles/table-style";
import type {TableSelection} from "../styles/table-style";

export function getLivePreviewPositionTarget(
	tableEl: HTMLTableElement,
): Element {
	return tableEl.closest(".cm-embed-block.cm-table-widget") ?? tableEl;
}

export function normalizeLivePreviewDocPosition(
	position: number,
	docLength: number,
): number | null {
	if (!Number.isInteger(position)) {
		return null;
	}

	if (position < 0 || position > docLength) {
		return null;
	}

	return position;
}

export function resolveLivePreviewTableBlock(
	doc: Text,
	blocks: MarkdownTableBlock[],
	position: number | null,
): MarkdownTableBlock | null {
	if (position === null) {
		return null;
	}

	const normalizedPosition = normalizeLivePreviewDocPosition(position, doc.length);
	if (normalizedPosition === null) {
		return null;
	}

	const lineNumber = doc.lineAt(normalizedPosition).number;
	return (
		getMarkdownTableBlockAtLine(blocks, lineNumber) ??
		getMarkdownTableBlockAtLine(blocks, Math.max(1, lineNumber - 1)) ??
		getMarkdownTableBlockAtLine(blocks, Math.min(doc.lines, lineNumber + 1))
	);
}

export interface LivePreviewMatchedTable<TBlock> {
	tableEl: HTMLTableElement;
	block: TBlock;
}

export interface LivePreviewBindingController {
	getColumnCount(tableEl: HTMLTableElement): number;
	getBoundTableStableId?(tableEl: HTMLTableElement): string | null;
	getSelectedTable?(): TableSelection | null;
	createTableSelection(
		filePath: string,
		tableIndex: number,
		lineStart: number,
		columnCount: number,
		tableEl: HTMLTableElement,
		options?: CreateTableSelectionOptions,
	): TableSelection;
	bindTableElement(
		owner: Component,
		tableEl: HTMLTableElement,
		binding: TableBinding,
	): void;
	unbindTableElement(tableEl: HTMLTableElement): void;
}

export interface LivePreviewSyncContext {
	owner: Component;
	controller: LivePreviewBindingController;
	doc: Text;
	filePath: string;
	previousFilePath: string | null;
	tables: HTMLTableElement[];
	visibleTables: Set<HTMLTableElement>;
	resolvePosition: (tableEl: HTMLTableElement) => number | null;
}

export interface LivePreviewSyncResult {
	deferredForFileSwitch: boolean;
	nextFilePath: string;
	seenTables: Set<HTMLTableElement>;
	shouldRetry: boolean;
}

export function syncMatchedLivePreviewTables<TBlock>(
	matchedTables: LivePreviewMatchedTable<TBlock>[],
	visibleTables: Set<HTMLTableElement>,
	bindTable: (tableEl: HTMLTableElement, block: TBlock) => void,
	unbindTable: (tableEl: HTMLTableElement) => void,
): Set<HTMLTableElement> {
	const seenTables = new Set<HTMLTableElement>();

	for (const {tableEl, block} of matchedTables) {
		seenTables.add(tableEl);
		bindTable(tableEl, block);
	}

	for (const tableEl of [...visibleTables]) {
		if (!seenTables.has(tableEl)) {
			unbindTable(tableEl);
			visibleTables.delete(tableEl);
		}
	}

	for (const tableEl of seenTables) {
		visibleTables.add(tableEl);
	}

	return seenTables;
}

export function syncLivePreviewTables(
	context: LivePreviewSyncContext,
): LivePreviewSyncResult {
	const {
		owner,
		controller,
		doc,
		filePath,
		previousFilePath,
		tables,
		visibleTables,
		resolvePosition,
	} = context;

	if (
		handleLivePreviewFileSwitch(
			previousFilePath,
			filePath,
			visibleTables,
			(tableEl) => controller.unbindTableElement(tableEl),
		)
	) {
		return {
			deferredForFileSwitch: true,
			nextFilePath: filePath,
			seenTables: new Set<HTMLTableElement>(),
			shouldRetry: false,
		};
	}

	const blocks = getMarkdownTableBlocks(doc);
	const matchedTables = matchResolvedLivePreviewTables(
		tables,
		(tableEl) =>
			resolveLivePreviewTableBlock(doc, blocks, resolvePosition(tableEl)),
		(block) => block.index,
	);
	const reservedStableIds = new Set<string>();
	const seenTables = syncMatchedLivePreviewTables(
		matchedTables,
		visibleTables,
		(tableEl, block) => {
			const selection = controller.createTableSelection(
				filePath,
				block.index,
				block.startLine,
				Math.max(block.columnCount, controller.getColumnCount(tableEl)),
				tableEl,
					{
						reservedStableIds,
						contextAnchor: buildMarkdownTableContextAnchor(doc, blocks, block),
						preferredStableId:
							controller.getBoundTableStableId?.(tableEl) ??
							getSelectedStableIdForBlock(
								controller.getSelectedTable?.() ?? null,
								filePath,
								block,
							),
					},
				);
			reservedStableIds.add(selection.stableId);
			controller.bindTableElement(owner, tableEl, {
				...selection,
				element: tableEl,
				mode: "live-preview",
			});
		},
		(tableEl) => controller.unbindTableElement(tableEl),
	);

	return {
		deferredForFileSwitch: false,
		nextFilePath: filePath,
		seenTables,
		shouldRetry:
			tables.length > 0 &&
			seenTables.size < Math.min(blocks.length, tables.length),
	};
}

function getSelectedStableIdForBlock(
	selection: TableSelection | null,
	filePath: string,
	block: MarkdownTableBlock,
): string | undefined {
	if (
		selection?.filePath !== filePath ||
		selection.tableIndex !== block.index ||
		selection.lineStart !== block.startLine
	) {
		return undefined;
	}

	return selection.stableId;
}

export function matchResolvedLivePreviewTables<TBlock>(
	tables: HTMLTableElement[],
	resolveBlock: (tableEl: HTMLTableElement) => TBlock | null,
	getBlockIndex: (block: TBlock) => number,
): LivePreviewMatchedTable<TBlock>[] {
	const matches: LivePreviewMatchedTable<TBlock>[] = [];
	const usedBlockIndexes = new Set<number>();

	for (const tableEl of tables) {
		const block = resolveBlock(tableEl);
		if (!block) {
			continue;
		}

		const blockIndex = getBlockIndex(block);
		if (usedBlockIndexes.has(blockIndex)) {
			continue;
		}

		usedBlockIndexes.add(blockIndex);
		matches.push({tableEl, block});
	}

	return matches;
}

export function handleLivePreviewFileSwitch(
	previousFilePath: string | null,
	nextFilePath: string | null,
	visibleTables: Set<HTMLTableElement>,
	unbindTable: (tableEl: HTMLTableElement) => void,
): boolean {
	if (!previousFilePath || !nextFilePath || previousFilePath === nextFilePath) {
		return false;
	}

	for (const tableEl of visibleTables) {
		unbindTable(tableEl);
	}

	visibleTables.clear();
	return true;
}
