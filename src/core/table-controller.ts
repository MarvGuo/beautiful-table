import {buildTableIdentityDescriptor} from "../identity/table-fingerprint";
import {BeautifulTableIdentityStore} from "../identity/table-identity-store";
import type {
	TableIdentityAnchor,
	TableIdentityDescriptor,
	TableIdentityResolveResult,
} from "../identity/table-identity-types";
import {Component, MarkdownView, Notice, TFile} from "obsidian";
import type {App, Editor, EditorPosition} from "obsidian";
import {MyPluginSettings} from "../plugin/settings";
import {
	applyTableStyle,
	buildLegacyTableKey,
	buildTableKey as buildPrimaryTableKey,
	clearTableStyle,
	getTableColumnCount,
	getTableHeaderText,
	TableAlignmentOption,
	TableBinding,
	TableSelection,
	TableStyleData,
	UNKNOWN_TABLE_LINE_START,
} from "../styles/table-style";
import {
	BEAUTIFUL_TABLE_STYLE_VIEW_TYPE,
	BeautifulTableStyleView,
} from "../ui/table-sidebar";
import {normalizeMarkdownTableMathSource} from "../markdown/markdown-table-math";
import {
	getMarkdownTableColumnSignatures,
	getMarkdownTableLineRange,
	moveMarkdownTableColumn,
	remapMarkdownTableColumns,
} from "../markdown/markdown-table";
import {arraysEqual, buildColumnIndexMap} from "./table-controller-utils";
import {
	normalizeTableMathInTable,
	scheduleDeferredTableMathNormalization,
} from "../rendering/table-math-normalizer";
import {BeautifulTableStyleStore} from "./table-style-store";
import {BeautifulTableSelectionState} from "./table-selection-state";
import {BeautifulTableBindingStore} from "./table-binding-store";
import {BeautifulTableDebugLogger} from "./table-debug-logger";

const MAX_COLUMN_LABEL_LENGTH = 8;

export interface BeautifulTableControllerHost {
	app: App;
	loadData(): Promise<unknown>;
	saveData(data: unknown): Promise<void>;
}

export interface CreateTableSelectionOptions {
	reservedStableIds?: ReadonlySet<string>;
	contextAnchor?: Partial<TableIdentityAnchor>;
	preferredStableId?: string;
}

export class BeautifulTableController {
	private readonly styleStore = new BeautifulTableStyleStore(this.host);
	private readonly selectionState = new BeautifulTableSelectionState();
	private readonly bindingStore = new BeautifulTableBindingStore();
	private readonly identityStore = new BeautifulTableIdentityStore(() => this.settings);
	private readonly debugLogger = new BeautifulTableDebugLogger(
		() => this.settings.enableDebugLogging,
	);
	private readonly pendingTableMathSourceNormalization = new Map<string, Promise<boolean>>();
	private lastKnownMarkdownViewMode: string | null = null;

	constructor(private readonly host: BeautifulTableControllerHost) {}

	get settings(): MyPluginSettings {
		return this.styleStore.settings;
	}

	private get app(): App {
		return this.host.app;
	}

	onunload(): void {
		this.selectionState.onunload();
		this.bindingStore.clearAllBindings((tableEl) => this.unbindTableElement(tableEl));
	}

	async loadSettings(): Promise<void> {
		await this.styleStore.loadSettings();
	}

	async saveSettings(): Promise<void> {
		await this.styleStore.saveSettings();
	}

	buildTableKey(
		filePath: string,
		lineStart: number,
		tableIndex: number,
	): string {
		const runtimeKey = buildPrimaryTableKey(filePath, lineStart, tableIndex);
		const compatibleRuntimeKeys = this.getCompatibleRuntimeKeys(filePath, lineStart, tableIndex);
		if (this.styleStore.migrateTableStyleKey(runtimeKey, compatibleRuntimeKeys)) {
			void this.saveSettings();
		}

		return runtimeKey;
	}

	buildTableIdentityDescriptor(
		filePath: string,
		lineStart: number,
		tableIndex: number,
		tableEl: HTMLTableElement,
		runtimeKey: string = this.buildTableKey(filePath, lineStart, tableIndex),
		options: CreateTableSelectionOptions = {},
	): TableIdentityDescriptor {
		return buildTableIdentityDescriptor({
			filePath,
			runtimeKey,
			lineStart,
			tableIndex,
			tableEl,
			contextAnchor: options.contextAnchor,
		});
	}

	resolveStableTableId(
		descriptor: TableIdentityDescriptor,
		options: CreateTableSelectionOptions = {},
	): TableIdentityResolveResult {
		return this.identityStore.resolveDescriptor(descriptor, options);
	}

	getBoundTableStableId(tableEl: HTMLTableElement): string | null {
		return this.bindingStore.getBinding(tableEl)?.stableId ?? null;
	}

	getPreferredStableIdForRuntimeTable(
		filePath: string,
		lineStart: number,
		tableIndex: number,
		columnCount?: number,
	): string | null {
		return this.bindingStore.getPreferredStableIdForRuntimeTable(
			filePath,
			lineStart,
			tableIndex,
			columnCount,
		);
	}

	getColumnCount(tableEl: HTMLTableElement): number {
		return getTableColumnCount(tableEl);
	}

	getSelectedTable(): TableSelection | null {
		return this.selectionState.getSelectedTable();
	}

	getSelectedTableSidebarToken(): number | null {
		return this.selectionState.getSelectedTableSidebarToken();
	}

	getSelectedTableColumnIndex(): number | null {
		return this.selectionState.getSelectedTableColumnIndex();
	}

	noteActiveMarkdownView(view: MarkdownView | null): void {
		this.lastKnownMarkdownViewMode = view?.getMode() ?? null;
	}

	isSelectedTableEditable(): boolean {
		if (this.getCurrentMarkdownViewMode() === "preview") {
			return false;
		}

		const selection = this.selectionState.getSelectedTable();
		const tableEl = this.selectionState.getSelectedTableElement();
		if (!selection || !tableEl?.isConnected) {
			return false;
		}

		const binding = this.bindingStore.getBinding(tableEl);
		return !!binding &&
			binding.mode === "live-preview" &&
			this.bindingStore.isBindingMatchingSelection(binding, selection);
	}

	private getCurrentMarkdownViewMode(): string | null {
		const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
		return activeView?.getMode() ?? this.lastKnownMarkdownViewMode;
	}

	private canEditSelectedTableStyle(stableId: string): boolean {
		const selection = this.selectionState.getSelectedTable();
		if (selection?.stableId !== stableId) {
			return true;
		}

		if (this.isSelectedTableEditable()) {
			return true;
		}

		this.refreshSidebarView();
		return false;
	}

	shouldPreserveSelectedColumnHighlight(): boolean {
		return this.selectionState.shouldPreserveSelectedColumnHighlight();
	}

	getLanguage() {
		return this.styleStore.getLanguage();
	}

	t(
		key: Parameters<BeautifulTableStyleStore["t"]>[0],
		vars?: Record<string, string | number>,
	): string {
		return this.styleStore.t(key, vars);
	}

	getResolvedStyle(stableId: string): TableStyleData {
		return this.styleStore.getResolvedStyle(stableId);
	}

	prestyleTableElement(tableEl: HTMLTableElement, stableId: string): void {
		this.applyStyleToElement(tableEl, stableId);
	}

	createReadingModeSelection(
		filePath: string,
		lineStart: number,
		columnCount: number,
		tableEl?: HTMLTableElement,
		options: CreateTableSelectionOptions = {},
	): TableSelection {
		const tableIndex = this.getReadingModeTableIndex(filePath, lineStart);

		return this.createTableSelection(
			filePath,
			tableIndex,
			lineStart,
			columnCount,
			tableEl,
			options,
		);
	}

	createTableSelection(
		filePath: string,
		tableIndex: number,
		lineStart: number,
		columnCount: number,
		tableEl?: HTMLTableElement,
		options: CreateTableSelectionOptions = {},
	): TableSelection {
		const runtimeKey = this.buildTableKey(filePath, lineStart, tableIndex);
		const stableId = this.resolveStableIdForTable(
			filePath,
			tableIndex,
			lineStart,
			columnCount,
			runtimeKey,
			tableEl,
			options,
		);

		return {
			stableId,
			key: runtimeKey,
			filePath,
			tableIndex,
			lineStart,
			columnCount,
		};
	}

	bindTableElement(
		owner: Component,
		tableEl: HTMLTableElement,
		binding: TableBinding,
	): number {
		if (this.settings.enableTableMathOptimization) {
			void this.normalizeTableMathSourceForFile(binding.filePath);
			normalizeTableMathInTable(tableEl);
			scheduleDeferredTableMathNormalization(owner, tableEl);
		}
		this.identityStore.clearMissingStableId(binding.filePath, binding.stableId);
		const measuredWidths = this.bindingStore.measureColumnWidths(tableEl);
		const currentColumnSignatures =
			this.bindingStore.getColumnSignaturesFromElement(tableEl);

		if (this.migrateBindingStyleIfNeeded(tableEl, binding)) {
			void this.saveSettings();
		}

		const hasStyleState = this.styleStore.hasStyleState(binding.stableId);
		const columnOrderChange = this.bindingStore.detectColumnOrderChange(tableEl, binding);
		const columnOrderChanged =
			columnOrderChange !== null && hasStyleState;
		let columnStyleStateReconciled = false;
		let transientColumnStateDeferred = false;
		if (columnOrderChanged) {
			this.debugTable("bind:column-order-change", binding, {
				columnOrderChange: this.previewColumnOrderChange(columnOrderChange),
			});
			this.applyColumnOrderChange(binding, columnOrderChange);
		} else if (
			hasStyleState &&
			this.shouldDeferUnmappableColumnSignatureState(
				binding,
				currentColumnSignatures,
			)
		) {
			transientColumnStateDeferred = true;
			this.debugTable("bind:defer-unmappable-signatures", binding, {
				currentColumnSignatures: this.previewSignatures(currentColumnSignatures),
			});
		} else {
			if (hasStyleState) {
				this.bindingStore.ensureStyleColumnSignatures(
					binding.stableId,
					this.bindingStore.getCommittedColumnSignatures(binding.stableId) ??
						currentColumnSignatures,
				);
			}
			this.bindingStore.commitColumnSignatures(
				binding.stableId,
				currentColumnSignatures,
			);
			columnStyleStateReconciled = hasStyleState &&
				this.reconcileColumnStyleStateToSettledSource(
					binding,
					currentColumnSignatures,
				);
		}
		const autoColumnWidthsSynced = !columnOrderChanged &&
			!columnStyleStateReconciled &&
			!transientColumnStateDeferred &&
			this.styleStore.syncAutoColumnWidthsIfUnmodified(
				binding.stableId,
				measuredWidths,
			);
		if (autoColumnWidthsSynced) {
			void this.saveSettings();
		}

		this.applyStyleToElement(tableEl, binding.stableId);

		const bindingVersion = this.bindingStore.bindTableElement(
			owner,
			tableEl,
			binding,
			(element, target) => this.activateBoundTableElement(element, target),
			(element, target, eventType) =>
				this.scheduleNativeColumnOrderRefresh(element, eventType, target),
		);

		const headerLabelsChanged = transientColumnStateDeferred
			? false
			: this.bindingStore.cacheColumnLabelsFromElement(
				tableEl,
				binding.stableId,
			);
		const selectionSync = binding.mode === "live-preview"
			? this.selectionState.syncSelectedTableFromBinding(binding)
			: {matchesCurrentBinding: false, hasChanged: false};
		const debugBindEnd = (result: string): void => {
			if (
				result === "complete" &&
				!columnOrderChanged &&
				!columnStyleStateReconciled &&
				!autoColumnWidthsSynced
			) {
				return;
			}

			this.debugTable("bind:end", binding, {
				result,
				columnOrderChanged,
				columnStyleStateReconciled,
				transientColumnStateDeferred,
				autoColumnWidthsSynced,
				headerLabelsChanged,
				selectionChanged: selectionSync.hasChanged,
			});
		};

		if (selectionSync.hasChanged) {
			this.refreshAllTables();
			this.refreshSidebarView();
		}

		if (columnOrderChanged) {
			this.refreshTablesForStableId(binding.stableId);
			this.refreshSidebarView();
			debugBindEnd("column-order-changed");
			return bindingVersion;
		}

		if (columnStyleStateReconciled) {
			this.refreshTablesForStableId(binding.stableId);
			this.refreshSidebarView();
			debugBindEnd("style-reconciled");
			return bindingVersion;
		}

		if (autoColumnWidthsSynced) {
			this.refreshTablesForStableId(binding.stableId);
			this.refreshSidebarView();
		}

		if (
			headerLabelsChanged &&
			this.selectionState.getSelectedTable()?.stableId === binding.stableId &&
			this.styleStore.getResolvedStyle(binding.stableId).headerRow
		) {
				this.refreshSidebarView();
			}

		debugBindEnd("complete");
		return bindingVersion;
	}

	unbindTableElement(tableEl: HTMLTableElement): void {
		const binding = this.bindingStore.unbindTableElement(tableEl);
		if (!binding) {
			return;
		}

		this.identityStore.markMissingStableId(binding.filePath, binding.stableId);
		this.selectionState.clearSelectedTableElementIfMatches(tableEl);
		clearTableStyle(tableEl);

		if (
			this.bindingStore.isBindingMatchingSelection(
				binding,
				this.selectionState.getSelectedTable(),
			)
		) {
			this.selectionState.requestSelectedTableValidation(() => this.validateSelectedTable());
		}
	}

	unbindTableElementIfVersionMatches(
		tableEl: HTMLTableElement,
		bindingVersion: number,
	): void {
		const binding = this.bindingStore.unbindTableElementIfVersionMatches(
			tableEl,
			bindingVersion,
		);
		if (!binding) {
			return;
		}

		this.identityStore.markMissingStableId(binding.filePath, binding.stableId);
		this.selectionState.clearSelectedTableElementIfMatches(tableEl);
		clearTableStyle(tableEl);

		if (
			this.bindingStore.isBindingMatchingSelection(
				binding,
				this.selectionState.getSelectedTable(),
			)
		) {
			this.selectionState.requestSelectedTableValidation(() => this.validateSelectedTable());
		}
	}

	selectTableByElement(tableEl: HTMLTableElement): void {
		const binding = this.bindingStore.getBinding(tableEl);
		if (binding && binding.mode === "live-preview") {
			void this.selectTable(binding);
		}
	}

	async selectTable(
		selection: TableSelection,
		options: {focusSidebar?: boolean} = {},
	): Promise<void> {
		const nextElement = this.bindingStore.getSelectionElement(
			selection,
			this.selectionState.getSelectedTableElement(),
		);
		if (nextElement && this.bindingStore.getBinding(nextElement)?.mode === "live-preview") {
			this.lastKnownMarkdownViewMode = "source";
		}

		const {selectionChanged} = this.selectionState.select(selection, nextElement);

		if (selectionChanged) {
			this.bindingStore.clearNativeHandleSelectionExcept(
				this.selectionState.getSelectedTableElement(),
			);
		}

		const initializedColumnWidths = await this.styleStore.initializeColumnWidthsOnce(
			selection,
			this.bindingStore.getMeasuredColumnWidths(selection.stableId),
		);

		if (selectionChanged || initializedColumnWidths) {
			this.refreshAllTables();
		}

		await this.openTableStyleSidebar({
			focus: options.focusSidebar ?? true,
		});
		this.refreshSidebarView();
	}

	async updateTableStyle(
		stableId: string,
		patch: Partial<TableStyleData>,
	): Promise<void> {
		if (!this.canEditSelectedTableStyle(stableId)) {
			return;
		}

		this.styleStore.updateTableStyleState(stableId, patch);
		await this.saveSettings();
		this.debugStyleRefresh("style:update", stableId);
		this.refreshTablesForStableId(stableId);
		this.refreshSidebarView();
	}

	async updateColumnWidth(
		stableId: string,
		columnIndex: number,
		width: string,
	): Promise<void> {
		if (!this.canEditSelectedTableStyle(stableId)) {
			return;
		}

		this.styleStore.updateColumnWidthState(stableId, columnIndex, width);
		await this.saveSettings();
		this.debugStyleRefresh("style:update-column-width", stableId, {
			columnIndex,
			width: this.styleStore.getResolvedStyle(stableId).columnWidths[columnIndex] ?? "",
		});
		this.refreshTablesForStableId(stableId);
		this.refreshSidebarView();
	}

	async adjustColumnWidth(
		stableId: string,
		columnIndex: number,
		direction: "increase" | "decrease",
	): Promise<void> {
		if (!this.canEditSelectedTableStyle(stableId)) {
			return;
		}

		this.styleStore.adjustColumnWidthState(stableId, columnIndex, direction);
		await this.saveSettings();
		this.debugStyleRefresh("style:adjust-column-width", stableId, {
			columnIndex,
			direction,
			width: this.styleStore.getResolvedStyle(stableId).columnWidths[columnIndex] ?? "",
		});
		this.refreshTablesForStableId(stableId);
		this.refreshSidebarView();
	}

	getColumnWidthInputValue(stableId: string, columnIndex: number): string {
		return this.styleStore.getColumnWidthInputValue(stableId, columnIndex);
	}

	getColumnDisplayLabel(selection: TableSelection, columnIndex: number): string {
		const fallbackLabel = this.t("columnLabel", {
			columnNumber: columnIndex + 1,
		});
		const style = this.styleStore.getResolvedStyle(selection.stableId);
		if (!style.headerRow) {
			return fallbackLabel;
		}

		const headerText = this.bindingStore.getHeaderText(
			selection,
			columnIndex,
			this.selectionState.getSelectedTableElement(),
		);
		if (headerText) {
			this.bindingStore.cacheColumnLabel(selection.stableId, columnIndex, headerText);
			return this.truncateColumnLabel(headerText);
		}

		const cachedLabel = this.bindingStore.getCachedColumnLabel(
			selection.stableId,
			columnIndex,
		);
		if (cachedLabel) {
			return this.truncateColumnLabel(cachedLabel);
		}

		return fallbackLabel;
	}

	async updateColumnAlignment(
		stableId: string,
		columnIndex: number,
		option: TableAlignmentOption | null,
	): Promise<void> {
		if (!this.canEditSelectedTableStyle(stableId)) {
			return;
		}

		this.styleStore.updateColumnAlignmentState(stableId, columnIndex, option);
		await this.saveSettings();
		this.debugStyleRefresh("style:update-column-alignment", stableId, {
			columnIndex,
			option,
		});
		this.refreshTablesForStableId(stableId);
		this.refreshSidebarView();
	}

	async resetTableStyle(stableId: string): Promise<void> {
		if (!this.canEditSelectedTableStyle(stableId)) {
			return;
		}

		this.styleStore.resetTableStyleState(
			stableId,
			this.bindingStore.getMeasuredColumnWidths(stableId),
		);
		await this.saveSettings();
		this.debugStyleRefresh("style:reset", stableId);
		this.refreshTablesForStableId(stableId);
		this.refreshSidebarView();
	}

	async moveSelectedTableColumn(
		selection: TableSelection,
		fromIndex: number,
		toIndex: number,
	): Promise<boolean> {
		if (!this.canEditSelectedTableStyle(selection.stableId)) {
			return false;
		}

		if (fromIndex === toIndex) {
			return false;
		}

		const file = this.app.vault.getAbstractFileByPath(selection.filePath);
		if (!(file instanceof TFile)) {
			return false;
		}

		const markdownView = this.getSourceMarkdownViewForFile(file);
		const activeEditor = markdownView
			? markdownView.editor
			: null;
		const source = activeEditor?.getValue() ?? await this.app.vault.read(file);
		const moveResult = moveMarkdownTableColumn(
			source,
			selection.tableIndex,
			fromIndex,
			toIndex,
		);

		if (!moveResult) {
			return false;
		}

		this.debugLogger.log("command-column-move:start", {
			filePath: selection.filePath,
			stableId: selection.stableId,
			tableIndex: selection.tableIndex,
			lineStart: selection.lineStart,
			fromIndex,
			toIndex,
			source: activeEditor ? "active-editor" : "vault",
			widthsBefore: this.styleStore.getResolvedStyle(selection.stableId).columnWidths,
		});

		this.styleStore.moveColumnStyleState(
			selection.stableId,
			selection.columnCount,
			fromIndex,
			toIndex,
		);
		this.bindingStore.moveStyleColumnSignatureState(
			selection.stableId,
			fromIndex,
			toIndex,
		);
		this.bindingStore.moveColumnSignatureState(selection.stableId, fromIndex, toIndex);
		this.bindingStore.moveColumnLabelState(
			selection.stableId,
			selection.columnCount,
			fromIndex,
			toIndex,
		);
		this.bindingStore.enableColumnLabelFallback(selection.stableId);
		if (activeEditor) {
			this.replaceEditorRange(
				activeEditor,
				moveResult.replacement,
				moveResult.startLineIndex,
				moveResult.endLineIndex,
				"beautiful-table-column-move",
				{exitTableSelection: true},
			);
		} else {
			await this.app.vault.modify(file, moveResult.source);
		}

		await this.saveSettings();

		this.refreshTablesForStableId(selection.stableId);
		window.setTimeout(() => {
			this.refreshTablesForStableId(selection.stableId);
			this.refreshSidebarView();
		}, 120);
		this.debugLogger.log("command-column-move:end", {
			filePath: selection.filePath,
			stableId: selection.stableId,
			tableIndex: selection.tableIndex,
			fromIndex,
			toIndex,
			widthsAfter: this.styleStore.getResolvedStyle(selection.stableId).columnWidths,
		});

		return true;
	}

	async normalizeTableMathSourceForFile(
		filePath: string,
	): Promise<boolean> {
		if (!this.settings.enableTableMathOptimization) {
			return false;
		}

		const pendingTask = this.pendingTableMathSourceNormalization.get(filePath);
		if (pendingTask) {
			return pendingTask;
		}

		const nextTask = this.normalizeTableMathSourceForFileInternal(filePath)
			.catch(() => false)
			.finally(() => {
				this.pendingTableMathSourceNormalization.delete(filePath);
			});
		this.pendingTableMathSourceNormalization.set(filePath, nextTask);
		return nextTask;
	}

	refreshAllTables(): void {
		this.bindingStore.refreshAllTables((tableEl, stableId) =>
			this.applyStyleToElement(tableEl, stableId),
		);
	}

	requestSelectedTableValidation(): void {
		this.selectionState.requestSelectedTableValidation(() => this.validateSelectedTable());
	}

	syncSelectedColumnFromCell(cell: HTMLTableCellElement | null): void {
		if (this.selectionState.syncSelectedColumnFromCell(cell)) {
			this.refreshSidebarView();
		}
	}

	async openTableStyleSidebar(
		options: {focus?: boolean} = {},
	): Promise<void> {
		const shouldFocus = options.focus ?? true;
		const existingLeaf =
			this.app.workspace.getLeavesOfType(BEAUTIFUL_TABLE_STYLE_VIEW_TYPE)[0] ??
			null;

		if (existingLeaf) {
			if (shouldFocus) {
				await this.app.workspace.revealLeaf(existingLeaf);
			}
			return;
		}

		const leaf =
			this.app.workspace.getRightLeaf(false) ??
			this.app.workspace.getRightLeaf(true);

		if (!leaf) {
			return;
		}

		await leaf.setViewState({
			type: BEAUTIFUL_TABLE_STYLE_VIEW_TYPE,
			active: shouldFocus,
		});
		await this.app.workspace.revealLeaf(leaf);
	}

	async openEditableTableStyleSidebar(
		options: {focus?: boolean} = {},
	): Promise<void> {
		const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (activeView?.getMode() === "preview") {
			new Notice(this.t("switchToLivePreviewNotice"));
			return;
		}

		await this.openTableStyleSidebar(options);
	}

	refreshSidebarView(): void {
		const leaf = this.app.workspace.getLeavesOfType(BEAUTIFUL_TABLE_STYLE_VIEW_TYPE)[0];
		if (leaf?.view instanceof BeautifulTableStyleView) {
			if (leaf.view.hasFocusedInteractiveControl()) {
				return;
			}
			leaf.view.render();
		}
	}

	syncSelectedTableForFileChange(file: TFile | null): void {
		if (this.selectionState.syncSelectedTableForFileChange(file?.path ?? null)) {
			this.bindingStore.clearNativeHandleSelectionExcept(null);
			this.refreshAllTables();
			this.refreshSidebarView();
		}
	}

	private applyStyleToElement(tableEl: HTMLTableElement, stableId: string): void {
		applyTableStyle(
			tableEl,
			this.styleStore.getResolvedStyle(stableId),
			this.isTableElementActive(tableEl, stableId),
		);
	}

	private isTableElementActive(tableEl: HTMLTableElement, stableId: string): boolean {
		const selection = this.selectionState.getSelectedTable();
		if (selection?.stableId !== stableId) {
			return false;
		}

		if (this.selectionState.getSelectedTableElement() !== tableEl) {
			return false;
		}

		const binding = this.bindingStore.getBinding(tableEl);
		return !!binding &&
			binding.mode === "live-preview" &&
			this.isSelectedTableEditable();
	}

	private refreshTablesForStableId(stableId: string): void {
		this.bindingStore.refreshTablesForStableId(stableId, (tableEl, tableStableId) =>
			this.applyStyleToElement(tableEl, tableStableId),
		);
	}

	private activateBoundTableElement(
		tableEl: HTMLTableElement,
		target: EventTarget | null,
	): void {
		const currentBinding = this.bindingStore.getBinding(tableEl);
		if (!currentBinding) {
			return;
		}
		if (currentBinding.mode !== "live-preview") {
			return;
		}

		const columnOrderChange = this.bindingStore.detectColumnOrderChange(
			currentBinding.element,
			currentBinding,
		);
		if (columnOrderChange !== null && this.styleStore.hasStyleState(currentBinding.stableId)) {
			this.debugTable("activate:column-order-change", currentBinding, {
				columnOrderChange: this.previewColumnOrderChange(columnOrderChange),
			});
			this.applyColumnOrderChange(currentBinding, columnOrderChange);
			this.refreshTablesForStableId(currentBinding.stableId);
		}

		void this.selectTable(currentBinding, {focusSidebar: false});
		this.syncSelectedColumnFromCell(
			this.bindingStore.getTableCellFromTarget(tableEl, target),
		);
	}

	private scheduleNativeColumnOrderRefresh(
		tableEl: HTMLTableElement,
		eventType: string,
		target: EventTarget | null,
	): void {
		const binding = this.bindingStore.getBinding(tableEl);
		if (binding) {
			this.debugTable("native-interaction:settled", binding, {
				eventType,
				target: this.describeEventTarget(target),
			});
		}
		const refresh = () => this.refreshNativeColumnOrderIfNeeded(tableEl);

		window.requestAnimationFrame(() => {
			refresh();
			window.setTimeout(refresh, 30);
		});
	}

	private refreshNativeColumnOrderIfNeeded(tableEl: HTMLTableElement): boolean {
		const binding = this.bindingStore.getBinding(tableEl);
		if (!binding) {
			this.debugLogger.log("native-refresh:skip", {
				reason: "missing-binding",
				connected: tableEl.isConnected,
			});
			return false;
		}
		if (binding.mode !== "live-preview") {
			this.debugTable("native-refresh:skip", binding, {reason: "not-live-preview"});
			return false;
		}
		if (!tableEl.isConnected) {
			this.debugTable("native-refresh:skip", binding, {reason: "disconnected"});
			return false;
		}
		if (!this.styleStore.hasStyleState(binding.stableId)) {
			this.debugTable("native-refresh:skip", binding, {reason: "missing-style-state"});
			return false;
		}

		const columnOrderChange = this.bindingStore.detectColumnOrderChange(tableEl, binding);
		if (!columnOrderChange) {
			this.debugTable("native-refresh:no-column-order-change", binding);
			return false;
		}

		this.debugTable("native-refresh:apply-column-order-change", binding, {
			columnOrderChange: this.previewColumnOrderChange(columnOrderChange),
		});
		this.applyColumnOrderChange(binding, columnOrderChange);
		this.refreshTablesForStableId(binding.stableId);
		this.refreshSidebarView();
		return true;
	}

	private validateSelectedTable(): void {
		const selection = this.selectionState.getSelectedTable();
		if (!selection) {
			return;
		}

		const nextElement = this.bindingStore.getPreferredTableElement(
			selection,
			this.selectionState.getSelectedTableElement(),
		);
		if (nextElement) {
			const previousElement = this.selectionState.getSelectedTableElement();
			this.selectionState.setSelectedTableElement(nextElement);
			if (previousElement !== nextElement) {
				this.refreshAllTables();
				this.refreshSidebarView();
			}
			return;
		}

		if (this.selectionState.clearSelectedTable()) {
			this.bindingStore.clearNativeHandleSelectionExcept(null);
			this.refreshAllTables();
			this.refreshSidebarView();
		}
	}

	private migrateBindingStyleIfNeeded(
		tableEl: HTMLTableElement,
		binding: TableBinding,
	): boolean {
		if (this.styleStore.hasStyleState(binding.stableId)) {
			return false;
		}

		return this.styleStore.migrateRuntimeStyleToStableId(binding.stableId, [binding.key]);
	}

	private resolveStableIdForTable(
		filePath: string,
		tableIndex: number,
		lineStart: number,
		columnCount: number,
		runtimeKey: string,
		tableEl?: HTMLTableElement,
		options: CreateTableSelectionOptions = {},
	): string {
		if (!tableEl) {
			return runtimeKey;
		}

		const descriptor = this.buildTableIdentityDescriptor(
			filePath,
			lineStart,
			tableIndex,
			tableEl,
			runtimeKey,
			options,
		);
		const resolved = this.resolveStableTableId(descriptor, options);
		const compatibleRuntimeKeys = [
			runtimeKey,
			...this.getCompatibleRuntimeKeys(filePath, lineStart, tableIndex).filter(
				(key) => key !== runtimeKey,
			),
		];

		if (this.styleStore.migrateRuntimeStyleToStableId(resolved.stableId, compatibleRuntimeKeys)) {
			void this.saveSettings();
		}

		return resolved.stableId;
	}

	private getReadingModeTableIndex(filePath: string, lineStart: number): number {
		const file = this.app.vault.getAbstractFileByPath(filePath);
		if (!(file instanceof TFile)) {
			return 0;
		}

		const sections = this.app.metadataCache
			.getFileCache(file)
			?.sections?.filter((section) => section.type === "table")
			.sort((left, right) => left.position.start.line - right.position.start.line) ?? [];
		const exactIndex = sections.findIndex(
			(section) => section.position.start.line === lineStart,
		);

		if (exactIndex >= 0) {
			return exactIndex;
		}

		return sections.filter((section) => section.position.start.line < lineStart).length;
	}

	private getCompatibleRuntimeKeys(
		filePath: string,
		lineStart: number,
		tableIndex: number,
	): string[] {
		const compatKeys = [buildLegacyTableKey(filePath, tableIndex)];
		if (lineStart !== UNKNOWN_TABLE_LINE_START) {
			compatKeys.push(
				buildPrimaryTableKey(filePath, UNKNOWN_TABLE_LINE_START, tableIndex),
			);
		}

		return compatKeys;
	}

	private getSourceMarkdownViewForFile(file: TFile): MarkdownView | null {
		const activeMarkdownView =
			this.app.workspace.getActiveViewOfType(MarkdownView);
		if (activeMarkdownView?.file === file && activeMarkdownView.getMode() === "source") {
			return activeMarkdownView;
		}

		for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
			if (
				leaf.view instanceof MarkdownView &&
				leaf.view.file === file &&
				leaf.view.getMode() === "source"
			) {
				return leaf.view;
			}
		}

		return null;
	}

	private replaceEditorRange(
		activeEditor: Editor,
		replacement: string,
		startLineIndex: number,
		endLineIndex: number,
		origin: string,
		options: {exitTableSelection?: boolean} = {},
	): void {
		const from = {line: startLineIndex, ch: 0};
		const to = {
			line: endLineIndex,
			ch: activeEditor.getLine(endLineIndex).length,
		};
		const selection = options.exitTableSelection
			? {from: this.getCursorAfterRewrittenBlock(activeEditor, endLineIndex)}
			: undefined;

		if (selection && typeof activeEditor.transaction === "function") {
			activeEditor.transaction(
				{
					changes: [{from, to, text: replacement}],
					selection,
				},
				origin,
			);
			activeEditor.focus();
			return;
		}

		activeEditor.replaceRange(replacement, from, to, origin);
		if (selection) {
			activeEditor.setCursor(selection.from);
			activeEditor.focus();
		}
	}

	private reconcileColumnStyleStateToSettledSource(
		binding: TableBinding,
		domSignatures: string[],
	): boolean {
		const sourceSignatures = this.getSourceColumnSignaturesForBinding(binding);
		if (!sourceSignatures || !arraysEqual(sourceSignatures, domSignatures)) {
			return false;
		}

		return this.remapColumnStyleStateToSignatures(
			binding.stableId,
			sourceSignatures,
		);
	}

	private getSourceColumnSignaturesForBinding(binding: TableBinding): string[] | null {
		const file = this.app.vault.getAbstractFileByPath(binding.filePath);
		if (!(file instanceof TFile)) {
			return null;
		}

		const markdownView = this.getSourceMarkdownViewForFile(file);
		const source = markdownView?.editor?.getValue();
		return source
			? getMarkdownTableColumnSignatures(source, binding.tableIndex)
			: null;
	}

	private shouldDeferUnmappableColumnSignatureState(
		binding: TableBinding,
		nextSignatures: string[],
	): boolean {
		if (binding.mode !== "live-preview") {
			return false;
		}

		const previousSignatures =
			this.bindingStore.getCommittedColumnSignatures(binding.stableId);
		if (
			!previousSignatures ||
			previousSignatures.length !== nextSignatures.length ||
			arraysEqual(previousSignatures, nextSignatures) ||
			buildColumnIndexMap(previousSignatures, nextSignatures)
		) {
			return false;
		}

		const sourceSignatures = this.getSourceColumnSignaturesForBinding(binding);
		if (!sourceSignatures) {
			return false;
		}

		return !arraysEqual(sourceSignatures, nextSignatures);
	}

	private remapColumnStyleStateToSignatures(
		stableId: string,
		targetSignatures: string[],
		fallbackBasisSignatures: string[] | null = null,
	): boolean {
		const basisSignatures =
			this.bindingStore.getStyleColumnSignatures(stableId) ??
			fallbackBasisSignatures;
		if (!basisSignatures || basisSignatures.length !== targetSignatures.length) {
			this.bindingStore.commitStyleColumnSignatures(stableId, targetSignatures);
			this.debugLogger.log("style-remap:reset-basis", {
				stableId,
				reason: "missing-or-length-mismatch",
				basisSignatures: this.previewSignatures(basisSignatures),
				targetSignatures: this.previewSignatures(targetSignatures),
			});
			return false;
		}

		if (arraysEqual(basisSignatures, targetSignatures)) {
			this.bindingStore.commitStyleColumnSignatures(stableId, targetSignatures);
			return false;
		}

		const newToOldColumnIndexes = buildColumnIndexMap(
			basisSignatures,
			targetSignatures,
		);
		if (!newToOldColumnIndexes) {
			if (
				this.shouldAdvanceStyleBasisAfterUnmappableChange(
					basisSignatures,
					targetSignatures,
				)
			) {
				this.bindingStore.commitStyleColumnSignatures(stableId, targetSignatures);
			}
			this.debugLogger.log("style-remap:unmappable", {
				stableId,
				basisSignatures: this.previewSignatures(basisSignatures),
				targetSignatures: this.previewSignatures(targetSignatures),
			});
			return false;
		}

		this.debugLogger.log("style-remap:apply", {
			stableId,
			newToOldColumnIndexes,
			widthsBefore: this.styleStore.getResolvedStyle(stableId).columnWidths,
			basisSignatures: this.previewSignatures(basisSignatures),
			targetSignatures: this.previewSignatures(targetSignatures),
		});
		this.styleStore.remapColumnStyleState(stableId, newToOldColumnIndexes);
		this.bindingStore.remapColumnLabelState(stableId, newToOldColumnIndexes);
		this.bindingStore.commitStyleColumnSignatures(stableId, targetSignatures);
		this.bindingStore.enableColumnLabelFallback(stableId);
		void this.saveSettings();
		this.debugLogger.log("style-remap:applied", {
			stableId,
			widthsAfter: this.styleStore.getResolvedStyle(stableId).columnWidths,
		});
		return true;
	}

	private shouldAdvanceStyleBasisAfterUnmappableChange(
		basisSignatures: string[],
		targetSignatures: string[],
	): boolean {
		const basisHeaders = basisSignatures.map((signature) =>
			this.getColumnSignatureHeader(signature),
		);
		const targetHeaders = targetSignatures.map((signature) =>
			this.getColumnSignatureHeader(signature),
		);
		const headerIndexMap = buildColumnIndexMap(basisHeaders, targetHeaders);

		if (!headerIndexMap) {
			return true;
		}

		return headerIndexMap.every(
			(oldColumnIndex, newColumnIndex) => oldColumnIndex === newColumnIndex,
		);
	}

	private getColumnSignatureHeader(signature: string): string {
		return signature.split("\u241f", 1)[0] ?? "";
	}

	private applyColumnOrderChange(
		binding: TableBinding,
		columnOrderChange: {
			newToOldColumnIndexes: number[];
			nextSignatures: string[];
			previousSignatures: string[];
		},
	): void {
		this.debugTable("column-order:apply-start", binding, {
			columnOrderChange: this.previewColumnOrderChange(columnOrderChange),
			widthsBefore: this.styleStore.getResolvedStyle(binding.stableId).columnWidths,
		});
		const nativeCommit = this.commitNativeColumnOrderChange(binding, columnOrderChange);
		this.finalizeNativeColumnReorder(binding, nativeCommit);
		this.remapColumnStyleStateToSignatures(
			binding.stableId,
			columnOrderChange.nextSignatures,
			columnOrderChange.previousSignatures,
		);
		this.bindingStore.commitColumnSignatures(
			binding.stableId,
			columnOrderChange.nextSignatures,
		);
		this.debugTable("column-order:apply-end", binding, {
			nativeCommit: nativeCommit ? "committed-or-context" : "none",
			widthsAfter: this.styleStore.getResolvedStyle(binding.stableId).columnWidths,
		});
	}

	private commitNativeColumnOrderChange(
		binding: TableBinding,
		columnOrderChange: {
			newToOldColumnIndexes: number[];
			nextSignatures: string[];
			previousSignatures: string[];
		},
	): {activeEditor: Editor; endLineIndex: number} | null {
		const file = this.app.vault.getAbstractFileByPath(binding.filePath);
		if (!(file instanceof TFile)) {
			this.debugTable("native-commit:skip", binding, {reason: "file-not-found"});
			return null;
		}

		const markdownView = this.getSourceMarkdownViewForFile(file);
		const activeEditor = markdownView?.editor ?? null;
		if (!activeEditor) {
			this.debugTable("native-commit:skip", binding, {reason: "missing-active-editor"});
			return null;
		}

		const source = activeEditor.getValue();
		const sourceRange = getMarkdownTableLineRange(source, binding.tableIndex);
		const commitContext = sourceRange
			? {activeEditor, endLineIndex: sourceRange.endLineIndex}
			: null;
		const sourceSignatures = getMarkdownTableColumnSignatures(
			source,
			binding.tableIndex,
		);
		if (!sourceSignatures) {
			this.debugTable("native-commit:skip", binding, {
				reason: "missing-source-signatures",
			});
			return commitContext;
		}

		if (arraysEqual(sourceSignatures, columnOrderChange.nextSignatures)) {
			this.debugTable("native-commit:source-already-matches", binding, {
				sourceSignatures: this.previewSignatures(sourceSignatures),
			});
			return commitContext;
		}

		if (!arraysEqual(sourceSignatures, columnOrderChange.previousSignatures)) {
			this.debugTable("native-commit:skip", binding, {
				reason: "source-not-previous-order",
				sourceSignatures: this.previewSignatures(sourceSignatures),
				previousSignatures: this.previewSignatures(columnOrderChange.previousSignatures),
				nextSignatures: this.previewSignatures(columnOrderChange.nextSignatures),
			});
			return commitContext;
		}

		const remapResult = remapMarkdownTableColumns(
			source,
			binding.tableIndex,
			columnOrderChange.newToOldColumnIndexes,
		);
		if (!remapResult || remapResult.source === source) {
			this.debugTable("native-commit:skip", binding, {
				reason: "remap-result-empty",
			});
			return commitContext;
		}

		this.debugTable("native-commit:replace-editor-range", binding, {
			startLineIndex: remapResult.startLineIndex,
			endLineIndex: remapResult.endLineIndex,
			newToOldColumnIndexes: columnOrderChange.newToOldColumnIndexes,
		});
		this.replaceEditorRange(
			activeEditor,
			remapResult.replacement,
			remapResult.startLineIndex,
			remapResult.endLineIndex,
			"beautiful-table-native-column-order",
			{exitTableSelection: true},
		);
		return {
			activeEditor,
			endLineIndex: remapResult.endLineIndex,
		};
	}

	private finalizeNativeColumnReorder(
		binding: TableBinding,
		commitContext: {activeEditor: Editor; endLineIndex: number} | null,
	): void {
		const cleanup = () => {
			this.bindingStore.clearNativeHandleSelection(binding.element);
			this.clearDomSelectionIfInsideTable(binding.element);
		};

		cleanup();
		if (commitContext) {
			this.exitEditorTableSelectionAfterLine(
				commitContext.activeEditor,
				commitContext.endLineIndex,
			);
		}
		window.requestAnimationFrame(() => cleanup());
	}

	private clearDomSelectionIfInsideTable(tableEl: HTMLTableElement): void {
		const selection = window.getSelection();
		if (!selection || selection.rangeCount === 0) {
			return;
		}

		const selectionContainer = tableEl.closest(".cm-table-widget") ?? tableEl;
		if (
			this.isSelectionNodeInsideElement(selection.anchorNode, selectionContainer) ||
			this.isSelectionNodeInsideElement(selection.focusNode, selectionContainer)
		) {
			selection.removeAllRanges();
		}
	}

	private isSelectionNodeInsideElement(
		node: Node | null,
		element: Element,
	): boolean {
		if (!node) {
			return false;
		}

		return node === element || element.contains(node);
	}

	private exitEditorTableSelectionAfterLine(
		activeEditor: Editor,
		endLineIndex: number,
	): void {
		activeEditor.setCursor(
			this.getCursorAfterRewrittenBlock(activeEditor, endLineIndex),
		);
		activeEditor.focus();
	}

	private getCursorAfterRewrittenBlock(
		activeEditor: Editor,
		endLineIndex: number,
	): EditorPosition {
		const nextLineIndex = endLineIndex + 1;
		const lastLineIndex = activeEditor.lastLine();

		if (nextLineIndex <= lastLineIndex) {
			return {line: nextLineIndex, ch: 0};
		}

		const fallbackLineIndex = Math.min(endLineIndex, lastLineIndex);
		return {
			line: fallbackLineIndex,
			ch: activeEditor.getLine(fallbackLineIndex).length,
		};
	}

	private async normalizeTableMathSourceForFileInternal(
		filePath: string,
	): Promise<boolean> {
		const file = this.app.vault.getAbstractFileByPath(filePath);
		if (!(file instanceof TFile)) {
			return false;
		}

		const markdownView = this.getSourceMarkdownViewForFile(file);
		const activeEditor = markdownView
			? markdownView.editor
			: null;
		const source = activeEditor?.getValue() ?? await this.app.vault.read(file);
		const normalization = normalizeMarkdownTableMathSource(source);

		if (normalization.replacements.length === 0) {
			return false;
		}

		if (activeEditor) {
			for (const replacement of [...normalization.replacements].reverse()) {
				activeEditor.replaceRange(
					replacement.replacement,
					{line: replacement.startLineIndex, ch: 0},
					{
						line: replacement.endLineIndex,
						ch: activeEditor.getLine(replacement.endLineIndex).length,
					},
					"beautiful-table-math-compat",
				);
			}

			return true;
		}

		await this.app.vault.modify(file, normalization.source);
		return true;
	}

	private truncateColumnLabel(label: string): string {
		if (label.length <= MAX_COLUMN_LABEL_LENGTH) {
			return label;
		}

		return `${label.slice(0, MAX_COLUMN_LABEL_LENGTH)}…`;
	}

	private debugTable(
		event: string,
		binding: TableBinding,
		extra: Record<string, unknown> = {},
	): void {
		if (!this.debugLogger.enabled) {
			return;
		}

		const tableEl = binding.element;
		this.debugLogger.log(event, {
			filePath: binding.filePath,
			stableId: binding.stableId,
			key: binding.key,
			mode: binding.mode,
			tableIndex: binding.tableIndex,
			lineStart: binding.lineStart,
			columnCount: binding.columnCount,
			connected: tableEl.isConnected,
			headers: this.getDebugHeaders(tableEl),
			renderedWidths: this.getDebugRenderedColumnWidths(tableEl),
			tableStyle: {
				tableLayout: tableEl.style.tableLayout,
				width: tableEl.style.width,
				minWidth: tableEl.style.minWidth,
				maxWidth: tableEl.style.maxWidth,
			},
			savedWidths: this.styleStore.getResolvedStyle(binding.stableId).columnWidths,
			domSignatures: this.previewSignatures(
				this.bindingStore.getColumnSignaturesFromElement(tableEl),
			),
			committedSignatures: this.previewSignatures(
				this.bindingStore.getCommittedColumnSignatures(binding.stableId),
			),
			styleBasisSignatures: this.previewSignatures(
				this.bindingStore.getStyleColumnSignatures(binding.stableId),
			),
			sourceSignatures: this.previewSignatures(
				this.getSourceColumnSignaturesForBinding(binding),
			),
			...extra,
		});
	}

	private debugStyleRefresh(
		event: string,
		stableId: string,
		extra: Record<string, unknown> = {},
	): void {
		if (!this.debugLogger.enabled) {
			return;
		}

		this.debugLogger.log(event, {
			stableId,
			bindings: this.bindingStore.getBindingRefreshStats(stableId),
			savedWidths: this.styleStore.getResolvedStyle(stableId).columnWidths,
			...extra,
		});
	}

	private getDebugHeaders(tableEl: HTMLTableElement): string[] {
		return Array.from({length: getTableColumnCount(tableEl)}, (_, columnIndex) =>
			getTableHeaderText(tableEl, columnIndex),
		);
	}

	private getDebugRenderedColumnWidths(tableEl: HTMLTableElement): string[] {
		const generatedCols = Array.from(
			tableEl.querySelectorAll("colgroup[data-beautiful-generated='true'] col"),
		);
		if (generatedCols.length > 0) {
			return generatedCols.map((col) => (col as HTMLTableColElement).style.width);
		}

		const firstRow = tableEl.rows[0];
		return Array.from(firstRow?.cells ?? []).map((cell) => {
			const width = cell.getBoundingClientRect().width;
			return width > 0 ? `${Math.round(width)}px` : "";
		});
	}

	private previewColumnOrderChange(
		columnOrderChange: {
			newToOldColumnIndexes: number[];
			nextSignatures: string[];
			previousSignatures: string[];
		} | null,
	): Record<string, unknown> | null {
		if (!columnOrderChange) {
			return null;
		}

		return {
			newToOldColumnIndexes: columnOrderChange.newToOldColumnIndexes,
			previousSignatures: this.previewSignatures(columnOrderChange.previousSignatures),
			nextSignatures: this.previewSignatures(columnOrderChange.nextSignatures),
		};
	}

	private previewSignatures(signatures: string[] | null): string[] | null {
		if (!signatures) {
			return null;
		}

		return signatures.map((signature) => this.previewText(signature));
	}

	private previewText(value: string): string {
		const normalizedValue = value.replace(/\s+/g, " ");
		return normalizedValue.length <= 120
			? normalizedValue
			: `${normalizedValue.slice(0, 120)}…`;
	}

	private describeEventTarget(target: EventTarget | null): string {
		if (!(target instanceof Element)) {
			return "";
		}

		const className = Array.from(target.classList).join(".");
		return [
			target.tagName.toLowerCase(),
			target.id ? `#${target.id}` : "",
			className ? `.${className}` : "",
		].join("");
	}
}
