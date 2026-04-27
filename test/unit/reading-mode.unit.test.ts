// @vitest-environment jsdom

import {MarkdownView, Plugin, TFile} from "obsidian";
import type {
	Component,
	MarkdownPostProcessorContext,
	MarkdownRenderChild,
} from "obsidian";
import {describe, expect, it, vi} from "vitest";
import {
	BeautifulReadingModeRebinder,
	registerReadingModeProcessor,
} from "../../src/modes/reading-mode";
import {
	getRenderedTableIndex,
	prestyleRenderedReadingModeTables,
	syncRenderedReadingModeTables,
} from "../../src/modes/reading-mode-utils";
import {
	buildTableKey as buildPrimaryTableKey,
	UNKNOWN_TABLE_LINE_START,
} from "../../src/styles/table-style";

function createSelection(
	filePath: string,
	tableIndex: number,
	lineStart: number,
	columnCount: number,
) {
	return {
		stableId: `stable:${filePath}:${lineStart}:${tableIndex}`,
		key: buildPrimaryTableKey(filePath, lineStart, tableIndex),
		filePath,
		tableIndex,
		lineStart,
		columnCount,
	};
}

describe("reading-mode table indexing", () => {
	describe("reading-mode processor binding", () => {
		it("binds rendered tables before markdown child onload runs", () => {
			const plugin = new Plugin();
			const activeChildren = new Set<MarkdownRenderChild>();
			let processor:
				| ((element: HTMLElement, context: MarkdownPostProcessorContext) => void)
				| null = null;

			plugin.registerMarkdownPostProcessor = vi.fn((
				callback: (
					element: HTMLElement,
					context: MarkdownPostProcessorContext,
				) => void,
			) => {
				processor = callback;
			});

			const bindTableElement = vi.fn(() => 7);
			const controller = {
				getColumnCount: vi.fn(() => 2),
				createTableSelection: vi.fn(
					(filePath: string, tableIndex: number, lineStart: number, columnCount: number) =>
						createSelection(filePath, tableIndex, lineStart, columnCount),
				),
				createReadingModeSelection: vi.fn(),
				bindTableElement,
				unbindTableElementIfVersionMatches: vi.fn(),
			};

			registerReadingModeProcessor(
				plugin,
				controller as never,
				activeChildren as never,
			);

			expect(processor).toBeTypeOf("function");

			document.body.innerHTML = `
				<div class="markdown-rendered">
					<table id="processor-table">
						<tr><td>A</td><td>B</td></tr>
					</table>
				</div>
			`;

			const table = document.getElementById("processor-table");
			let addedChild: MarkdownRenderChild | null = null;
			const context: MarkdownPostProcessorContext = {
				sourcePath: "Beautiful Table.md",
				addChild(child) {
					addedChild = child;
				},
				getSectionInfo() {
					return {lineStart: 12};
				},
			};

			expect(table).toBeInstanceOf(HTMLTableElement);

			processor?.(document.body.firstElementChild as HTMLElement, context);

			expect(bindTableElement).toHaveBeenCalledTimes(1);
			expect(bindTableElement).toHaveBeenCalledWith(
				expect.objectContaining({containerEl: expect.any(HTMLElement)}),
				table,
				expect.objectContaining({
					key: buildPrimaryTableKey("Beautiful Table.md", 12, 0),
					filePath: "Beautiful Table.md",
					tableIndex: 0,
					lineStart: 12,
					columnCount: 2,
					mode: "reading",
					element: table,
				}),
			);
			expect(controller.createReadingModeSelection).not.toHaveBeenCalled();
			expect(addedChild).toBeTruthy();

			(addedChild as (MarkdownRenderChild & {onload(): void}) | null)?.onload();
			expect(bindTableElement).toHaveBeenCalledTimes(1);

			(addedChild as (MarkdownRenderChild & {onunload(): void}) | null)?.onunload();
			expect(controller.unbindTableElementIfVersionMatches).toHaveBeenCalledWith(table, 7);
		});
	});

	describe("rendered table lookup", () => {
		it("uses current rendered table order inside the markdown container", () => {
			document.body.innerHTML = `
				<div class="markdown-rendered">
					<p>Intro</p>
					<table id="first"></table>
					<div>
						<table id="second"></table>
					</div>
					<table id="third"></table>
				</div>
			`;

			const secondTable = document.getElementById("second");

			expect(secondTable).toBeInstanceOf(HTMLTableElement);
			expect(getRenderedTableIndex(secondTable as HTMLTableElement)).toBe(1);
		});

		it("returns null when the table is outside a rendered markdown container", () => {
			document.body.innerHTML = `<table id="standalone"></table>`;

			const table = document.getElementById("standalone");

			expect(table).toBeInstanceOf(HTMLTableElement);
			expect(getRenderedTableIndex(table as HTMLTableElement)).toBeNull();
		});
	});

	describe("rendered table prestyling", () => {
		it("applies saved table keys in rendered order before binding", () => {
			document.body.innerHTML = `
				<div class="markdown-rendered">
					<table id="first"></table>
					<div>
						<table id="second"></table>
					</div>
				</div>
			`;

			const root = document.body.firstElementChild;
			const firstTable = document.getElementById("first");
			const secondTable = document.getElementById("second");
			const prestyleTableElement = vi.fn();
			const controller = {
				getColumnCount: vi.fn(() => 2),
				createTableSelection: vi.fn(
					(filePath: string, tableIndex: number, lineStart: number, columnCount: number) =>
						createSelection(filePath, tableIndex, lineStart, columnCount),
				),
				prestyleTableElement,
			};

			expect(root).toBeInstanceOf(HTMLElement);
			expect(firstTable).toBeInstanceOf(HTMLTableElement);
			expect(secondTable).toBeInstanceOf(HTMLTableElement);

			prestyleRenderedReadingModeTables(
				root as HTMLElement,
				"Beautiful Table.md",
				[4, 12],
				controller,
			);

			expect(prestyleTableElement).toHaveBeenCalledTimes(2);
			expect(prestyleTableElement).toHaveBeenNthCalledWith(
				1,
				firstTable,
				createSelection("Beautiful Table.md", 0, 4, 2).stableId,
			);
			expect(prestyleTableElement).toHaveBeenNthCalledWith(
				2,
				secondTable,
				createSelection("Beautiful Table.md", 1, 12, 2).stableId,
			);
		});

		it("skips tables that are already prestyled", () => {
			document.body.innerHTML = `
				<div class="markdown-rendered">
					<table id="first" data-beautiful-styled="true"></table>
					<table id="second"></table>
				</div>
			`;

			const root = document.body.firstElementChild;
			const secondTable = document.getElementById("second");
			const prestyleTableElement = vi.fn();
			const controller = {
				getColumnCount: vi.fn(() => 2),
				createTableSelection: vi.fn(
					(filePath: string, tableIndex: number, lineStart: number, columnCount: number) =>
						createSelection(filePath, tableIndex, lineStart, columnCount),
				),
				prestyleTableElement,
			};

			expect(root).toBeInstanceOf(HTMLElement);
			expect(secondTable).toBeInstanceOf(HTMLTableElement);

			prestyleRenderedReadingModeTables(
				root as HTMLElement,
				"Beautiful Table.md",
				[4, 12],
				controller,
			);

			expect(prestyleTableElement).toHaveBeenCalledTimes(1);
			expect(prestyleTableElement).toHaveBeenCalledWith(
				secondTable,
				createSelection("Beautiful Table.md", 1, 12, 2).stableId,
			);
		});

		it("observes the markdown view before preview mode becomes active", async () => {
			const plugin = new Plugin();
			const view = new MarkdownView();
			const file = new TFile();
			file.path = "Beautiful Table.md";
			view.file = file;
			view.getMode = () => "source";
			plugin.app.workspace.getActiveViewOfType = () => view;
			plugin.app.vault.getAbstractFileByPath = () => file;
			plugin.app.metadataCache.getFileCache = () => ({
				sections: [
					{
						type: "table",
						position: {
							start: {line: 8},
						},
					},
				],
			});

			const controller = {
				getColumnCount: () => 2,
				createTableSelection: (
					filePath: string,
					tableIndex: number,
					lineStart: number,
					columnCount: number,
				) => createSelection(filePath, tableIndex, lineStart, columnCount),
				prestyleTableElement: vi.fn(),
				bindTableElement: vi.fn(),
				unbindTableElement: vi.fn(),
				noteActiveMarkdownView: vi.fn(),
			};
			const rebinder = new BeautifulReadingModeRebinder(plugin, controller as never);

			rebinder.refreshNow();

			view.containerEl.innerHTML = `
				<div class="markdown-preview-view markdown-rendered">
					<table id="preview-table">
						<tr><td>A</td><td>B</td></tr>
					</table>
				</div>
			`;
			await Promise.resolve();
			await Promise.resolve();

			const table = view.containerEl.querySelector("#preview-table");
			expect(table).toBeInstanceOf(HTMLTableElement);
			expect(controller.prestyleTableElement).toHaveBeenCalledTimes(1);
			expect(controller.prestyleTableElement).toHaveBeenCalledWith(
				table,
				createSelection("Beautiful Table.md", 0, 8, 2).stableId,
			);

			rebinder.destroy();
		});
	});

	describe("rendered table rebinding", () => {
		it("rebinds cached preview tables after switching away and back", () => {
			const owner = {} as Component;

			const bindTableElement = vi.fn();
			const unbindTableElement = vi.fn();
			const controller = {
				getColumnCount: (tableEl: HTMLTableElement) =>
					Math.max(...Array.from(tableEl.rows).map((row) => row.cells.length), 0),
				createTableSelection: (
					filePath: string,
					tableIndex: number,
					lineStart: number,
					columnCount: number,
				) => createSelection(filePath, tableIndex, lineStart, columnCount),
				bindTableElement,
				unbindTableElement,
			};

			document.body.innerHTML = `
				<div id="note-a" class="markdown-preview-view">
					<table id="a1"><tr><td>A1</td></tr></table>
					<table id="a2"><tr><td>A2</td><td>B2</td></tr></table>
				</div>
				<div id="note-b" class="markdown-preview-view">
					<table id="b1"><tr><td>B1</td></tr></table>
				</div>
			`;

			const noteA = document.getElementById("note-a");
			const noteB = document.getElementById("note-b");

			expect(noteA).toBeInstanceOf(HTMLElement);
			expect(noteB).toBeInstanceOf(HTMLElement);

			let visibleTables = syncRenderedReadingModeTables(
				owner,
				controller,
				noteA as HTMLElement,
				"Beautiful Table.md",
				[4, 12],
				new Set<HTMLTableElement>(),
			);

			expect(bindTableElement).toHaveBeenCalledTimes(2);
			expect(unbindTableElement).not.toHaveBeenCalled();

			visibleTables = syncRenderedReadingModeTables(
				owner,
				controller,
				noteB as HTMLElement,
				"Other Note.md",
				[3],
				visibleTables,
			);

			expect(bindTableElement).toHaveBeenCalledTimes(3);
			expect(unbindTableElement).toHaveBeenCalledTimes(2);

			visibleTables = syncRenderedReadingModeTables(
				owner,
				controller,
				noteA as HTMLElement,
				"Beautiful Table.md",
				[4, 12],
				visibleTables,
			);

			expect(bindTableElement).toHaveBeenCalledTimes(5);
			expect(unbindTableElement).toHaveBeenCalledTimes(3);
			expect(visibleTables.size).toBe(2);
		});

		it("falls back to the pending key when rendered tables exceed cached metadata", () => {
			const owner = {} as Component;
			const bindTableElement = vi.fn();
			const controller = {
				getColumnCount: (tableEl: HTMLTableElement) =>
					Math.max(...Array.from(tableEl.rows).map((row) => row.cells.length), 0),
				createTableSelection: (
					filePath: string,
					tableIndex: number,
					lineStart: number,
					columnCount: number,
				) => createSelection(filePath, tableIndex, lineStart, columnCount),
				bindTableElement,
				unbindTableElement: vi.fn(),
			};

			// metadata 少于真实表格数时，后面的表格仍然应该被绑定。
			document.body.innerHTML = `
				<div id="note-a" class="markdown-rendered">
					<table id="a1"><tr><td>A1</td></tr></table>
					<table id="a2"><tr><td>A2</td><td>B2</td></tr></table>
				</div>
			`;

			const noteA = document.getElementById("note-a");
			const secondTable = document.getElementById("a2");

			expect(noteA).toBeInstanceOf(HTMLElement);
			expect(secondTable).toBeInstanceOf(HTMLTableElement);

			const visibleTables = syncRenderedReadingModeTables(
				owner,
				controller,
				noteA as HTMLElement,
				"Beautiful Table.md",
				[4],
				new Set<HTMLTableElement>(),
			);

			expect(bindTableElement).toHaveBeenCalledTimes(2);
			expect(bindTableElement).toHaveBeenNthCalledWith(
				2,
				owner,
				secondTable,
				expect.objectContaining({
					key: buildPrimaryTableKey(
						"Beautiful Table.md",
						UNKNOWN_TABLE_LINE_START,
						1,
					),
					tableIndex: 1,
					lineStart: UNKNOWN_TABLE_LINE_START,
					columnCount: 2,
					mode: "reading",
				}),
			);
			expect(visibleTables.size).toBe(2);
		});

		it("passes reserved stable ids while rebinding duplicate rendered tables", () => {
			const owner = {} as Component;
			const reservedSizes: number[] = [];
			const controller = {
				getColumnCount: (tableEl: HTMLTableElement) =>
					Math.max(...Array.from(tableEl.rows).map((row) => row.cells.length), 0),
				createTableSelection: (
					filePath: string,
					tableIndex: number,
					lineStart: number,
					columnCount: number,
					_tableEl: HTMLTableElement,
					options?: {reservedStableIds?: ReadonlySet<string>},
				) => {
					reservedSizes.push(options?.reservedStableIds?.size ?? -1);
					return {
						...createSelection(filePath, tableIndex, lineStart, columnCount),
						stableId: `stable-${tableIndex}`,
					};
				},
				bindTableElement: vi.fn(),
				unbindTableElement: vi.fn(),
			};

			document.body.innerHTML = `
				<div id="note-a" class="markdown-rendered">
					<table id="a1"><tr><td>A1</td><td>B1</td></tr></table>
					<table id="a2"><tr><td>A1</td><td>B1</td></tr></table>
				</div>
			`;

			const noteA = document.getElementById("note-a");

			expect(noteA).toBeInstanceOf(HTMLElement);

			syncRenderedReadingModeTables(
				owner,
				controller,
				noteA as HTMLElement,
				"Beautiful Table.md",
				[4, 12],
				new Set<HTMLTableElement>(),
			);

			expect(reservedSizes).toEqual([0, 1]);
		});

		it("passes existing runtime stable ids as preferred ids while rebinding", () => {
			const owner = {} as Component;
			const preferredIds: Array<string | undefined> = [];
			const controller = {
				getColumnCount: (tableEl: HTMLTableElement) =>
					Math.max(...Array.from(tableEl.rows).map((row) => row.cells.length), 0),
				getPreferredStableIdForRuntimeTable: (
					_filePath: string,
					lineStart: number,
					tableIndex: number,
					columnCount?: number,
				) =>
					lineStart === 12 && tableIndex === 1 && columnCount === 2
						? "stable-live-preview"
						: null,
				createTableSelection: (
					filePath: string,
					tableIndex: number,
					lineStart: number,
					columnCount: number,
					_tableEl: HTMLTableElement,
					options?: {preferredStableId?: string},
				) => {
					preferredIds.push(options?.preferredStableId);
					return {
						...createSelection(filePath, tableIndex, lineStart, columnCount),
						stableId: options?.preferredStableId ?? `stable-${tableIndex}`,
					};
				},
				bindTableElement: vi.fn(),
				unbindTableElement: vi.fn(),
			};

			document.body.innerHTML = `
				<div id="note-a" class="markdown-rendered">
					<table id="a1"><tr><td>A1</td><td>B1</td></tr></table>
					<table id="a2"><tr><td>A2</td><td>B2</td></tr></table>
				</div>
			`;

			const noteA = document.getElementById("note-a");
			const secondTable = document.getElementById("a2");

			expect(noteA).toBeInstanceOf(HTMLElement);
			expect(secondTable).toBeInstanceOf(HTMLTableElement);

			syncRenderedReadingModeTables(
				owner,
				controller,
				noteA as HTMLElement,
				"Beautiful Table.md",
				[4, 12],
				new Set<HTMLTableElement>(),
			);

			expect(preferredIds).toEqual([undefined, "stable-live-preview"]);
			expect(controller.bindTableElement).toHaveBeenNthCalledWith(
				2,
				owner,
				secondTable,
				expect.objectContaining({
					stableId: "stable-live-preview",
					mode: "reading",
				}),
			);
		});
	});
});
