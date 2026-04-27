import {
	Component,
	MarkdownPostProcessorContext,
	MarkdownRenderChild,
	MarkdownView,
	Plugin,
	TFile,
} from "obsidian";
import type {BeautifulTableController} from "../core/table-controller";
import {UNKNOWN_TABLE_LINE_START} from "../styles/table-style";
import {
	getRenderedTableIndex,
	prestyleRenderedReadingModeTables,
	syncActiveReadingModeTables,
} from "./reading-mode-utils";

export class BeautifulReadingModeChild extends MarkdownRenderChild {
	private bindingVersion: number | null = null;

	constructor(
		private readonly controller: BeautifulTableController,
		private readonly sourceTable: HTMLTableElement,
		private readonly context: MarkdownPostProcessorContext,
		private readonly onDispose: (child: BeautifulReadingModeChild) => void,
	) {
		super(sourceTable.parentElement ?? sourceTable);
	}

	bind(): void {
		if (this.bindingVersion !== null) {
			return;
		}

		const sectionInfo = this.context.getSectionInfo(this.sourceTable);
		const lineStart = sectionInfo?.lineStart ?? UNKNOWN_TABLE_LINE_START;
		const columnCount = this.controller.getColumnCount(this.sourceTable);
		const renderedTableIndex = getRenderedTableIndex(this.sourceTable);
		const selection = renderedTableIndex !== null
			? this.controller.createTableSelection(
				this.context.sourcePath,
				renderedTableIndex,
				lineStart,
				columnCount,
				this.sourceTable,
			)
			: this.controller.createReadingModeSelection(
				this.context.sourcePath,
				lineStart,
				columnCount,
				this.sourceTable,
			);

		this.bindingVersion = this.controller.bindTableElement(this, this.sourceTable, {
			...selection,
			element: this.sourceTable,
			mode: "reading",
		});
	}

	onload(): void {
		this.bind();
	}

	onunload(): void {
		if (this.bindingVersion !== null) {
			this.controller.unbindTableElementIfVersionMatches(
				this.sourceTable,
				this.bindingVersion,
			);
			this.bindingVersion = null;
		}
		this.onDispose(this);
	}
}

export class BeautifulReadingModeRebinder {
	private readonly owner = new Component();
	private visibleTables = new Set<HTMLTableElement>();
	private syncAnimationFrame: number | null = null;
	private settledSyncTimeout: number | null = null;
	private previewObserver: MutationObserver | null = null;
	private observedContainer: HTMLElement | null = null;
	private observedFilePath: string | null = null;

	constructor(
		private readonly plugin: Plugin,
		private readonly controller: BeautifulTableController,
	) {}

	start(): void {
		this.owner.load();
		this.scheduleRefresh();
		this.scheduleSettledRefresh();
	}

	refreshNow(): void {
		if (this.syncAnimationFrame !== null) {
			window.cancelAnimationFrame(this.syncAnimationFrame);
			this.syncAnimationFrame = null;
		}

		this.refreshActiveView();
	}

	destroy(): void {
		this.disconnectPreviewObserver();

		if (this.syncAnimationFrame !== null) {
			window.cancelAnimationFrame(this.syncAnimationFrame);
			this.syncAnimationFrame = null;
		}

		if (this.settledSyncTimeout !== null) {
			window.clearTimeout(this.settledSyncTimeout);
			this.settledSyncTimeout = null;
		}

		for (const tableEl of this.visibleTables) {
			this.controller.unbindTableElement(tableEl);
		}

		this.visibleTables.clear();
		this.owner.unload();
	}

	scheduleRefresh(): void {
		if (this.syncAnimationFrame !== null) {
			return;
		}

		this.syncAnimationFrame = window.requestAnimationFrame(() => {
			this.syncAnimationFrame = null;
			this.refreshActiveView();
		});
	}

	scheduleSettledRefresh(): void {
		if (this.settledSyncTimeout !== null) {
			window.clearTimeout(this.settledSyncTimeout);
		}

		this.settledSyncTimeout = window.setTimeout(() => {
			this.settledSyncTimeout = null;
			this.scheduleRefresh();
		}, 120);
	}

	private refreshActiveView(): void {
		const view = this.plugin.app.workspace.getActiveViewOfType(MarkdownView);
		this.controller.noteActiveMarkdownView(view);
		const viewMode = view?.getMode() ?? null;
		const filePath = view?.file instanceof TFile ? view.file.path : null;
		const renderedRoot = view ? getActiveReadingModeRoot(view) : null;
		const tableLineStarts =
			view?.file instanceof TFile
				? getReadingModeTableLineStarts(this.plugin, view.file)
				: [];
		this.updatePreviewObserver(viewMode, filePath, view?.containerEl ?? null);
		if (viewMode === "preview" && filePath && renderedRoot) {
			prestyleRenderedReadingModeTables(
				renderedRoot,
				filePath,
				tableLineStarts,
				this.controller,
			);
		}

		this.visibleTables = syncActiveReadingModeTables({
			owner: this.owner,
			controller: this.controller,
			viewMode,
			filePath,
			renderedRoot,
			tableLineStarts,
			visibleTables: this.visibleTables,
		});
	}

	private updatePreviewObserver(
		viewMode: string | null,
		filePath: string | null,
		viewContainer: HTMLElement | null,
	): void {
		if (!filePath || !viewContainer) {
			this.disconnectPreviewObserver();
			return;
		}

		if (
			this.previewObserver &&
			this.observedContainer === viewContainer &&
			this.observedFilePath === filePath
		) {
			return;
		}

		this.disconnectPreviewObserver();
		this.observedContainer = viewContainer;
		this.observedFilePath = filePath;
		this.previewObserver = new MutationObserver(() => {
			if (!this.observedContainer || !this.observedFilePath) {
				return;
			}

			const renderedRoot = getReadingModeRootFromContainer(this.observedContainer);
			if (!renderedRoot) {
				return;
			}

			const file = this.plugin.app.vault.getAbstractFileByPath(this.observedFilePath);
			const tableLineStarts = file instanceof TFile
				? getReadingModeTableLineStarts(this.plugin, file)
				: [];
			prestyleRenderedReadingModeTables(
				renderedRoot,
				this.observedFilePath,
				tableLineStarts,
				this.controller,
			);
		});
		this.previewObserver.observe(viewContainer, {
			childList: true,
			subtree: true,
		});
	}

	private disconnectPreviewObserver(): void {
		this.previewObserver?.disconnect();
		this.previewObserver = null;
		this.observedContainer = null;
		this.observedFilePath = null;
	}
}

export function registerReadingModeProcessor(
	plugin: Plugin,
	controller: BeautifulTableController,
	activeChildren: Set<BeautifulReadingModeChild>,
): void {
	plugin.registerMarkdownPostProcessor(
		(
			element: HTMLElement,
			context: MarkdownPostProcessorContext,
		): void => {
			const tables = [
				...(element instanceof HTMLTableElement ? [element] : []),
				...Array.from(element.querySelectorAll("table")),
			];

			for (const table of tables) {
				if (!(table instanceof HTMLTableElement)) {
					continue;
				}

				const child = new BeautifulReadingModeChild(
					controller,
					table,
					context,
					(disposedChild) => {
						activeChildren.delete(disposedChild);
					},
				);

				child.bind();
				activeChildren.add(child);
				context.addChild(child);
			}
		},
	);

	plugin.register(() => {
		for (const child of [...activeChildren]) {
			child.unload();
		}

		activeChildren.clear();
	});
}

function getActiveReadingModeRoot(view: MarkdownView): HTMLElement | null {
	return getReadingModeRootFromContainer(view.containerEl);
}

function getReadingModeRootFromContainer(container: ParentNode): HTMLElement | null {
	const previewRoot = container.querySelector(".markdown-preview-view");
	if (previewRoot instanceof HTMLElement) {
		return previewRoot;
	}

	const renderedRoot = container.querySelector(".markdown-rendered");
	return renderedRoot instanceof HTMLElement ? renderedRoot : null;
}

function getReadingModeTableLineStarts(plugin: Plugin, file: TFile): number[] {
	return plugin.app.metadataCache
		.getFileCache(file)
		?.sections?.filter((section) => section.type === "table")
		.sort((left, right) => left.position.start.line - right.position.start.line)
		.map((section) => section.position.start.line) ?? [];
}
