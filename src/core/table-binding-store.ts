import {Component} from "obsidian";
import {buildBestFitColumnWidths} from "../styles/column-widths";
import {
	arraysEqual,
	buildColumnIndexMap,
	countNonEmptyLabels,
	moveColumnArray,
	normalizeColumnSignatureText,
	remapColumnArray,
} from "./table-controller-utils";
import {
	getTableColumnCount,
	getTableHeaderText,
	TableBinding,
	TableSelection,
	UNKNOWN_TABLE_LINE_START,
} from "../styles/table-style";

const COLUMN_LABEL_FALLBACK_WINDOW_MS = 800;
const PREFERRED_RUNTIME_LINE_TOLERANCE = 3;

export interface ColumnOrderChange {
	newToOldColumnIndexes: number[];
	nextSignatures: string[];
	previousSignatures: string[];
}
	
export class BeautifulTableBindingStore {
	private readonly tableBindings = new Map<HTMLTableElement, TableBinding>();
	private readonly tableElementsByStableId = new Map<string, Set<HTMLTableElement>>();
	private readonly bindingVersions = new Map<HTMLTableElement, number>();
	private readonly columnSignaturesByStableId = new Map<string, string[]>();
	private readonly styleColumnSignaturesByStableId = new Map<string, string[]>();
	private readonly columnLabelsByStableId = new Map<string, string[]>();
	private readonly columnLabelFallbackUntilByStableId = new Map<string, number>();
	private nextBindingVersion = 1;

	bindTableElement(
		owner: Component,
		tableEl: HTMLTableElement,
		binding: TableBinding,
		onActivate: (
			tableEl: HTMLTableElement,
			target: EventTarget | null,
		) => void,
		onNativeInteractionSettled?: (
			tableEl: HTMLTableElement,
			target: EventTarget | null,
			eventType: string,
		) => void,
	): number {
		const existingBinding = this.tableBindings.get(tableEl);
		const bindingVersion = this.nextBindingVersion;
		this.nextBindingVersion += 1;

		if (!existingBinding) {
			owner.register(() => this.unbindTableElementIfVersionMatches(tableEl, bindingVersion));
			owner.registerDomEvent(
				tableEl,
				"pointerdown",
				(event: PointerEvent) => {
					if (event.button !== 0) {
						return;
					}

					onActivate(tableEl, event.target);
				},
				{capture: true},
			);
			owner.registerDomEvent(
				tableEl,
				"click",
				(event: MouseEvent) => {
					onActivate(tableEl, event.target);
				},
				{capture: true},
			);
			for (const eventName of ["pointerup", "mouseup", "dragend"] as const) {
				owner.registerDomEvent(
					tableEl,
					eventName,
					(event: Event) => {
						onNativeInteractionSettled?.(tableEl, event.target, event.type);
					},
					{capture: true},
				);
			}
		} else if (existingBinding.stableId !== binding.stableId) {
			this.removeTableElementFromStableIdMap(tableEl, existingBinding);
		}

		this.tableBindings.set(tableEl, binding);
		this.bindingVersions.set(tableEl, bindingVersion);
		tableEl.setAttribute("data-beautiful-table-key", binding.key);

		if (!this.tableElementsByStableId.has(binding.stableId)) {
			this.tableElementsByStableId.set(binding.stableId, new Set());
		}

		this.tableElementsByStableId.get(binding.stableId)?.add(tableEl);
		return bindingVersion;
	}

	unbindTableElement(tableEl: HTMLTableElement): TableBinding | null {
		const binding = this.tableBindings.get(tableEl);
		if (!binding) {
			return null;
		}

		this.tableBindings.delete(tableEl);
		this.bindingVersions.delete(tableEl);
		this.removeTableElementFromStableIdMap(tableEl, binding);
		return binding;
	}

	unbindTableElementIfVersionMatches(
		tableEl: HTMLTableElement,
		bindingVersion: number,
	): TableBinding | null {
		if (this.bindingVersions.get(tableEl) !== bindingVersion) {
			return null;
		}

		return this.unbindTableElement(tableEl);
	}

	getBinding(tableEl: HTMLTableElement): TableBinding | null {
		return this.tableBindings.get(tableEl) ?? null;
	}

	getPreferredStableIdForRuntimeTable(
		filePath: string,
		lineStart: number,
		tableIndex: number,
		columnCount?: number,
	): string | null {
		let bestBinding: TableBinding | null = null;
		let bestScore = Number.NEGATIVE_INFINITY;

		for (const binding of this.tableBindings.values()) {
			if (binding.filePath !== filePath || !binding.element.isConnected) {
				continue;
			}

			if (columnCount !== undefined && binding.columnCount !== columnCount) {
				continue;
			}

			const lineDistance = getRuntimeLineDistance(binding.lineStart, lineStart);
			const sameTableIndex = binding.tableIndex === tableIndex;
			if (!sameTableIndex && lineDistance > 0) {
				continue;
			}

			if (
				lineDistance > PREFERRED_RUNTIME_LINE_TOLERANCE &&
				lineDistance !== 0
			) {
				continue;
			}

			const score =
				(binding.mode === "live-preview" ? 100 : 0) +
				(sameTableIndex ? 20 : 0) -
				lineDistance;

			if (score > bestScore) {
				bestScore = score;
				bestBinding = binding;
			}
		}

		return bestBinding?.stableId ?? null;
	}

	getBindingRefreshStats(stableId: string): {
		total: number;
		reading: number;
		livePreview: number;
	} {
		const elements = this.tableElementsByStableId.get(stableId);
		if (!elements) {
			return {total: 0, reading: 0, livePreview: 0};
		}

		let reading = 0;
		let livePreview = 0;
		for (const tableEl of elements) {
			const binding = this.tableBindings.get(tableEl);
			if (binding?.mode === "reading") {
				reading += 1;
			} else if (binding?.mode === "live-preview") {
				livePreview += 1;
			}
		}

		return {
			total: elements.size,
			reading,
			livePreview,
		};
	}

	findStyleMigrationSourceStableId(
		tableEl: HTMLTableElement,
		binding: Pick<TableBinding, "stableId" | "filePath">,
		hasStyleState: (stableId: string) => boolean,
	): string | null {
		const existingBinding = this.tableBindings.get(tableEl);
		if (
			existingBinding &&
			existingBinding.stableId !== binding.stableId &&
			existingBinding.filePath === binding.filePath &&
			hasStyleState(existingBinding.stableId)
		) {
			return existingBinding.stableId;
		}

		const nextSignatures = this.getColumnSignaturesFromElement(tableEl);
		let matchedStableId: string | null = null;

		for (const [candidateStableId, candidateSignatures] of this.columnSignaturesByStableId.entries()) {
			if (
				candidateStableId === binding.stableId ||
				!hasStyleState(candidateStableId) ||
				!arraysEqual(candidateSignatures, nextSignatures) ||
				this.hasConnectedElementForStableId(candidateStableId, tableEl)
			) {
				continue;
			}

			if (matchedStableId && matchedStableId !== candidateStableId) {
				return null;
			}

			matchedStableId = candidateStableId;
		}

		return matchedStableId;
	}

	refreshAllTables(
		applyStyle: (tableEl: HTMLTableElement, stableId: string) => void,
	): void {
		for (const [tableEl, binding] of this.tableBindings.entries()) {
			applyStyle(tableEl, binding.stableId);
		}
	}

	refreshTablesForStableId(
		stableId: string,
		applyStyle: (tableEl: HTMLTableElement, stableId: string) => void,
	): void {
		const elements = this.tableElementsByStableId.get(stableId);
		if (!elements) {
			return;
		}

		for (const tableEl of elements) {
			applyStyle(tableEl, stableId);
		}
	}

	clearAllBindings(unbind: (tableEl: HTMLTableElement) => void): void {
		for (const tableEl of [...this.tableBindings.keys()]) {
			unbind(tableEl);
		}
	}

	detectColumnOrderChange(
		tableEl: HTMLTableElement,
		binding: TableBinding,
	): ColumnOrderChange | null {
		const nextSignatures = this.getColumnSignaturesFromElement(tableEl);
		const previousSignatures = this.columnSignaturesByStableId.get(binding.stableId);

		if (
			!previousSignatures ||
			previousSignatures.length !== nextSignatures.length ||
			arraysEqual(previousSignatures, nextSignatures)
		) {
			return null;
		}

		const newToOldColumnIndexes = buildColumnIndexMap(
			previousSignatures,
			nextSignatures,
		);
		return newToOldColumnIndexes
			? {newToOldColumnIndexes, nextSignatures, previousSignatures}
			: null;
	}

	commitColumnSignatures(stableId: string, signatures: string[]): void {
		this.columnSignaturesByStableId.set(stableId, [...signatures]);
	}

	getCommittedColumnSignatures(stableId: string): string[] | null {
		const signatures = this.columnSignaturesByStableId.get(stableId);
		return signatures ? [...signatures] : null;
	}

	commitColumnSignaturesFromElement(
		stableId: string,
		tableEl: HTMLTableElement,
	): void {
		this.commitColumnSignatures(stableId, this.getColumnSignaturesFromElement(tableEl));
	}

	getStyleColumnSignatures(stableId: string): string[] | null {
		const signatures = this.styleColumnSignaturesByStableId.get(stableId);
		return signatures ? [...signatures] : null;
	}

	ensureStyleColumnSignatures(stableId: string, signatures: string[]): void {
		if (this.styleColumnSignaturesByStableId.has(stableId)) {
			return;
		}

		this.commitStyleColumnSignatures(stableId, signatures);
	}

	commitStyleColumnSignatures(stableId: string, signatures: string[]): void {
		this.styleColumnSignaturesByStableId.set(stableId, [...signatures]);
	}

	moveColumnSignatureState(
		stableId: string,
		fromIndex: number,
		toIndex: number,
	): void {
		const signatures = this.columnSignaturesByStableId.get(stableId);
		if (
			!signatures ||
			fromIndex >= signatures.length ||
			toIndex >= signatures.length
		) {
			return;
		}

		const nextSignatures = moveColumnArray(
			signatures,
			signatures.length,
			fromIndex,
			toIndex,
			"",
		);
		this.columnSignaturesByStableId.set(stableId, nextSignatures);
	}

	moveStyleColumnSignatureState(
		stableId: string,
		fromIndex: number,
		toIndex: number,
	): void {
		const signatures = this.styleColumnSignaturesByStableId.get(stableId);
		if (
			!signatures ||
			fromIndex >= signatures.length ||
			toIndex >= signatures.length
		) {
			return;
		}

		this.styleColumnSignaturesByStableId.set(
			stableId,
			moveColumnArray(signatures, signatures.length, fromIndex, toIndex, ""),
		);
	}

	remapColumnLabelState(stableId: string, newToOldColumnIndexes: number[]): void {
		this.columnLabelsByStableId.set(
			stableId,
			remapColumnArray(
				this.columnLabelsByStableId.get(stableId) ?? [],
				newToOldColumnIndexes,
				"",
			),
		);
	}

	moveColumnLabelState(
		stableId: string,
		columnCount: number,
		fromIndex: number,
		toIndex: number,
	): void {
		const labels = this.columnLabelsByStableId.get(stableId);
		if (!labels) {
			return;
		}

		this.columnLabelsByStableId.set(
			stableId,
			moveColumnArray(labels, columnCount, fromIndex, toIndex, ""),
		);
	}

	getMeasuredColumnWidths(stableId: string): string[] {
		const elements = this.tableElementsByStableId.get(stableId);
		const tableEl = elements?.values().next().value;

		return tableEl ? this.measureColumnWidths(tableEl) : [];
	}

	measureColumnWidths(tableEl: HTMLTableElement): string[] {
		return buildBestFitColumnWidths(tableEl);
	}

	cacheColumnLabelsFromElement(tableEl: HTMLTableElement, stableId: string): boolean {
		const columnCount = getTableColumnCount(tableEl);
		const nextLabels = Array.from({length: columnCount}, (_, columnIndex) =>
			getTableHeaderText(tableEl, columnIndex),
		);
		const previousLabels = this.columnLabelsByStableId.get(stableId) ?? [];
		const shouldPreservePreviousLabels =
			columnCount === previousLabels.length &&
			countNonEmptyLabels(nextLabels) === 0 &&
			countNonEmptyLabels(previousLabels) > 0;
		const effectiveLabels = shouldPreservePreviousLabels
			? previousLabels
			: nextLabels;
		this.columnLabelsByStableId.set(stableId, effectiveLabels);

		return !arraysEqual(previousLabels, effectiveLabels);
	}

	cacheColumnLabel(stableId: string, columnIndex: number, label: string): void {
		const labels = [...(this.columnLabelsByStableId.get(stableId) ?? [])];
		labels[columnIndex] = label;
		this.columnLabelsByStableId.set(stableId, labels);
	}

	getCachedColumnLabel(stableId: string, columnIndex: number): string {
		return this.columnLabelsByStableId.get(stableId)?.[columnIndex] ?? "";
	}

	enableColumnLabelFallback(stableId: string): void {
		this.columnLabelFallbackUntilByStableId.set(
			stableId,
			Date.now() + COLUMN_LABEL_FALLBACK_WINDOW_MS,
		);
	}

	canUseColumnLabelFallback(stableId: string): boolean {
		return Date.now() <= (this.columnLabelFallbackUntilByStableId.get(stableId) ?? 0);
	}

	getHeaderText(
		selection: TableSelection,
		columnIndex: number,
		selectedTableElement: HTMLTableElement | null,
	): string {
		const preferredTableEl = this.getPreferredTableElement(
			selection,
			selectedTableElement,
		);
		const preferredHeaderText = preferredTableEl
			? getTableHeaderText(preferredTableEl, columnIndex)
			: "";

		if (preferredHeaderText) {
			return preferredHeaderText;
		}

		const elements =
			this.tableElementsByStableId.get(selection.stableId) ??
			this.tableElementsByStableId.get(selection.key);
		if (!elements || elements.size === 0) {
			return "";
		}

		for (const tableEl of elements) {
			if (!tableEl.isConnected) {
				continue;
			}

			const headerText = getTableHeaderText(tableEl, columnIndex);
			if (headerText) {
				return headerText;
			}
		}

		return "";
	}

	getSelectionElement(
		selection: TableSelection,
		selectedTableElement: HTMLTableElement | null,
	): HTMLTableElement | null {
		const possibleElement = (selection as Partial<TableBinding>).element;
		if (possibleElement instanceof HTMLTableElement && possibleElement.isConnected) {
			return possibleElement;
		}

		return this.getPreferredTableElement(selection, selectedTableElement);
	}

	getPreferredTableElement(
		selection: TableSelection,
		selectedTableElement: HTMLTableElement | null,
	): HTMLTableElement | null {
		if (
			selectedTableElement?.isConnected &&
			this.doesElementMatchSelection(selectedTableElement, selection)
		) {
			return selectedTableElement;
		}

		const elements = this.tableElementsByStableId.get(selection.stableId);
		if (!elements) {
			return null;
		}

		for (const tableEl of elements) {
			if (tableEl.isConnected && this.doesElementMatchSelection(tableEl, selection)) {
				return tableEl;
			}
		}

		return null;
	}

	clearNativeHandleSelectionExcept(
		activeTableEl: HTMLTableElement | null,
	): void {
		const cleanup = () => {
			for (const tableEl of this.tableBindings.keys()) {
				if (tableEl === activeTableEl) {
					continue;
				}

				this.clearNativeSelectionState(tableEl);
			}
		};

		cleanup();
		window.requestAnimationFrame(() => cleanup());
	}

	clearNativeHandleSelection(tableEl: HTMLTableElement): void {
		const cleanup = () => this.clearNativeSelectionState(tableEl);

		cleanup();
		window.requestAnimationFrame(() => cleanup());
	}

	getTableCellFromTarget(
		tableEl: HTMLTableElement,
		target: EventTarget | null,
	): HTMLTableCellElement | null {
		if (!(target instanceof Node) || !tableEl.contains(target)) {
			return null;
		}

		const targetElement = target instanceof Element ? target : target.parentElement;
		const cell = targetElement?.closest("th, td");
		return cell instanceof HTMLTableCellElement ? cell : null;
	}

	isBindingMatchingSelection(
		binding: TableBinding,
		selection: TableSelection | null,
	): boolean {
		return !!selection &&
			binding.stableId === selection.stableId &&
			binding.filePath === selection.filePath;
	}

	private removeTableElementFromStableIdMap(
		tableEl: HTMLTableElement,
		binding: TableBinding,
	): void {
		this.tableElementsByStableId.get(binding.stableId)?.delete(tableEl);

		if (this.tableElementsByStableId.get(binding.stableId)?.size === 0) {
			this.tableElementsByStableId.delete(binding.stableId);
		}
	}

	private hasConnectedElementForStableId(
		stableId: string,
		excludedTableEl: HTMLTableElement | null,
	): boolean {
		const tableElements = this.tableElementsByStableId.get(stableId);
		if (!tableElements) {
			return false;
		}

		for (const tableEl of tableElements) {
			if (tableEl !== excludedTableEl && tableEl.isConnected) {
				return true;
			}
		}

		return false;
	}

	private clearNativeSelectionState(tableEl: HTMLTableElement): void {
		const widget = tableEl.closest(".cm-table-widget");
		if (widget instanceof HTMLElement) {
			widget.removeClass("is-selected", "is-dragging", "mod-dragging");
		}

		const cells = Array.from(tableEl.querySelectorAll("th, td")).filter(
			(cell): cell is HTMLTableCellElement => cell instanceof HTMLTableCellElement,
		);

		for (const cell of cells) {
			cell.removeClass(
				"mod-active-row-handle",
				"mod-active-col-handle",
				"is-selected",
				"mod-dragging",
				"start",
				"end",
				"top",
				"bottom",
			);
		}
	}

	getColumnSignaturesFromElement(tableEl: HTMLTableElement): string[] {
		const columnCount = getTableColumnCount(tableEl);

		return Array.from({length: columnCount}, (_, columnIndex) => {
			const cells = Array.from(
				tableEl.querySelectorAll(`tr > :nth-child(${columnIndex + 1})`),
			).filter((cell): cell is HTMLTableCellElement => cell instanceof HTMLTableCellElement);
			const cellTexts = cells
				.slice(0, 12)
				.map((cell, rowIndex) =>
					normalizeColumnSignatureText(
						rowIndex === 0
							? getTableHeaderText(tableEl, columnIndex)
							: cell.textContent ?? "",
					),
				);

			return cellTexts.join("\u241f");
		});
	}

	private doesElementMatchSelection(
		tableEl: HTMLTableElement,
		selection: TableSelection,
	): boolean {
		const binding = this.tableBindings.get(tableEl);
		return (
			binding?.stableId === selection.stableId &&
			binding.filePath === selection.filePath
		);
	}
}

function getRuntimeLineDistance(leftLineStart: number, rightLineStart: number): number {
	if (
		leftLineStart === UNKNOWN_TABLE_LINE_START ||
		rightLineStart === UNKNOWN_TABLE_LINE_START
	) {
		return leftLineStart === rightLineStart ? 0 : Number.POSITIVE_INFINITY;
	}

	return Math.abs(leftLineStart - rightLineStart);
}
