import {Extension} from "@codemirror/state";
import {EditorView, ViewPlugin, ViewUpdate} from "@codemirror/view";
import {Component, editorInfoField, editorLivePreviewField, MarkdownFileInfo} from "obsidian";
import type {BeautifulTableController} from "../core/table-controller";
import {
	getLivePreviewPositionTarget,
	syncLivePreviewTables,
} from "./live-preview-utils";

export function createBeautifulTableLivePreviewExtension(
	controller: BeautifulTableController,
): Extension {
	return ViewPlugin.fromClass(
		class BeautifulTableLivePreviewView {
			private readonly owner = new Component();
			private readonly visibleTables = new Set<HTMLTableElement>();
			private readonly tableMutationObserver = new MutationObserver((mutations) => {
				if (mutations.some((mutation) => this.isTableMutation(mutation))) {
					this.scheduleSyncTables();
					this.scheduleSettledSyncTables();
				}
			});
			private syncAnimationFrame: number | null = null;
			private selectedColumnAnimationFrame: number | null = null;
			private selectedColumnClearTimeout: number | null = null;
			private settledSyncTimeout: number | null = null;
			private retrySyncAttempts = 0;
			private lastFilePath: string | null = null;

			constructor(private readonly view: EditorView) {
				this.owner.load();
				this.observeTableMutations();
				this.syncTables();
				this.scheduleSyncSelectedColumn();
			}

			update(update: ViewUpdate): void {
				if (
					update.docChanged ||
					update.selectionSet ||
					update.viewportChanged ||
					update.geometryChanged ||
					update.focusChanged
				) {
					this.scheduleSyncTables();
					this.scheduleSettledSyncTables();
					this.scheduleSyncSelectedColumn();
					if (update.docChanged) {
						controller.requestSelectedTableValidation();
					}
				}
			}

			destroy(): void {
				if (this.syncAnimationFrame !== null) {
					window.cancelAnimationFrame(this.syncAnimationFrame);
					this.syncAnimationFrame = null;
				}

				if (this.selectedColumnAnimationFrame !== null) {
					window.cancelAnimationFrame(this.selectedColumnAnimationFrame);
					this.selectedColumnAnimationFrame = null;
				}

				if (this.selectedColumnClearTimeout !== null) {
					window.clearTimeout(this.selectedColumnClearTimeout);
					this.selectedColumnClearTimeout = null;
				}

				if (this.settledSyncTimeout !== null) {
					window.clearTimeout(this.settledSyncTimeout);
					this.settledSyncTimeout = null;
				}

				this.tableMutationObserver.disconnect();
				for (const tableEl of this.visibleTables) {
					controller.unbindTableElement(tableEl);
				}

				this.visibleTables.clear();
				this.owner.unload();
			}

			private syncTables(): void {
				this.tableMutationObserver.disconnect();

				if (!(this.view.state.field(editorLivePreviewField, false) ?? false)) {
					this.lastFilePath = null;
					this.clearTables();
					this.observeTableMutations();
					return;
				}

				const filePath = this.getFilePath();
				if (!filePath) {
					this.lastFilePath = null;
					this.clearTables();
					this.observeTableMutations();
					return;
				}

				const tables = Array.from(
					this.view.dom.querySelectorAll(".cm-table-widget table"),
				).filter(
					(tableEl): tableEl is HTMLTableElement =>
						tableEl instanceof HTMLTableElement,
				);
				const syncResult = syncLivePreviewTables({
					owner: this.owner,
					controller,
					doc: this.view.state.doc,
					filePath,
					previousFilePath: this.lastFilePath,
					tables,
					visibleTables: this.visibleTables,
					resolvePosition: (tableEl) => this.safePosAtDom(tableEl),
				});
				this.lastFilePath = syncResult.nextFilePath;

				if (syncResult.deferredForFileSwitch) {
					this.retrySyncAttempts = 0;
					this.scheduleSyncTables();
					this.observeTableMutations();
					return;
				}

				if (
					syncResult.shouldRetry &&
					this.retrySyncAttempts < 3
				) {
					this.retrySyncAttempts += 1;
					this.scheduleSyncTables();
					this.scheduleSettledSyncTables();
					this.observeTableMutations();
					return;
				}

				this.retrySyncAttempts = 0;

				this.syncSelectedColumnFromSelection();
				this.observeTableMutations();
			}

			private clearTables(): void {
				for (const tableEl of this.visibleTables) {
					controller.unbindTableElement(tableEl);
				}

				this.visibleTables.clear();
			}

			private scheduleSyncTables(): void {
				if (this.syncAnimationFrame !== null) {
					return;
				}

				this.syncAnimationFrame = window.requestAnimationFrame(() => {
					this.syncAnimationFrame = null;
					this.syncTables();
				});
			}

			private scheduleSettledSyncTables(): void {
				if (this.settledSyncTimeout !== null) {
					window.clearTimeout(this.settledSyncTimeout);
				}

				this.settledSyncTimeout = window.setTimeout(() => {
					this.settledSyncTimeout = null;
					this.scheduleSyncTables();
				}, 80);
			}

			private scheduleSyncSelectedColumn(): void {
				if (this.selectedColumnAnimationFrame !== null) {
					return;
				}

				this.selectedColumnAnimationFrame = window.requestAnimationFrame(() => {
					this.selectedColumnAnimationFrame = null;
					this.syncSelectedColumnFromSelection();
				});
			}

			private syncSelectedColumnFromSelection(): void {
				const activeCell = this.getActiveTableCell();

				if (activeCell) {
					this.clearPendingSelectedColumnClear();
					controller.syncSelectedColumnFromCell(activeCell);
					return;
				}

				this.scheduleSelectedColumnClear();
			}

			private getActiveTableCell(): HTMLTableCellElement | null {
				return (
					this.getTableCellFromNode(document.activeElement) ??
					this.getTableCellFromNode(document.getSelection()?.anchorNode ?? null) ??
					this.getTableCellFromEditorSelection()
				);
			}

			private getTableCellFromEditorSelection(): HTMLTableCellElement | null {
				const selectionHead = this.view.state.selection.main.head;
				try {
					return this.getTableCellFromNode(this.view.domAtPos(selectionHead).node);
				} catch {
					return null;
				}
			}

			private getTableCellFromNode(node: Node | null): HTMLTableCellElement | null {
				if (!node || !this.view.dom.contains(node)) {
					return null;
				}

				const element = node instanceof Element ? node : node.parentElement;
				const cell = element?.closest("th, td");
				if (!(cell instanceof HTMLTableCellElement)) {
					return null;
				}

				const tableEl = cell.closest("table");
				if (
					!(tableEl instanceof HTMLTableElement) ||
					tableEl.closest(".cm-table-widget") === null
				) {
					return null;
				}

				return cell;
			}

			private scheduleSelectedColumnClear(): void {
				if (this.selectedColumnClearTimeout !== null) {
					return;
				}

					this.selectedColumnClearTimeout = window.setTimeout(() => {
						this.selectedColumnClearTimeout = null;
						const activeCell = this.getActiveTableCell();
						if (activeCell) {
							controller.syncSelectedColumnFromCell(activeCell);
							return;
						}

						if (controller.shouldPreserveSelectedColumnHighlight()) {
							this.scheduleSelectedColumnClear();
							return;
						}

						controller.syncSelectedColumnFromCell(null);
					}, 90);
				}

			private clearPendingSelectedColumnClear(): void {
				if (this.selectedColumnClearTimeout === null) {
					return;
				}

				window.clearTimeout(this.selectedColumnClearTimeout);
				this.selectedColumnClearTimeout = null;
			}

			private observeTableMutations(): void {
				this.tableMutationObserver.observe(this.view.dom, {
					attributes: true,
					childList: true,
					characterData: true,
					subtree: true,
				});
			}

			private isTableMutation(mutation: MutationRecord): boolean {
				if (this.isTableRelatedNode(mutation.target)) {
					return true;
				}

				return Array.from(mutation.addedNodes)
					.concat(Array.from(mutation.removedNodes))
					.some((node) => this.isTableRelatedNode(node));
			}

			private isTableRelatedNode(node: Node): boolean {
				if (node instanceof HTMLTableElement) {
					return true;
				}

				const element = node instanceof Element ? node : node.parentElement;
				return element?.closest("table") !== null;
			}

			private getFilePath(): string | null {
				const editorInfo = this.view.state.field(
					editorInfoField,
					false,
				) as MarkdownFileInfo | undefined;

				return editorInfo?.file?.path ?? null;
			}

			private safePosAtDom(tableEl: HTMLTableElement): number | null {
				try {
					return this.view.posAtDOM(getLivePreviewPositionTarget(tableEl), 0);
				} catch {
					return null;
				}
			}
		},
	);
}
