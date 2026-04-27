// @vitest-environment jsdom

import type {Component} from "obsidian";
import {describe, expect, it, vi} from "vitest";
import {syncActiveReadingModeTables} from "../../src/modes/reading-mode-utils";
import {buildTableKey as buildPrimaryTableKey} from "../../src/styles/table-style";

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

function createReadingModeController() {
	return {
		buildTableKey: (filePath: string, lineStart: number, tableIndex: number) =>
			buildPrimaryTableKey(filePath, lineStart, tableIndex),
		getColumnCount: (tableEl: HTMLTableElement) =>
			Math.max(...Array.from(tableEl.rows).map((row) => row.cells.length), 0),
		createTableSelection: (
			filePath: string,
			tableIndex: number,
			lineStart: number,
			columnCount: number,
		) => createSelection(filePath, tableIndex, lineStart, columnCount),
		bindTableElement: vi.fn(),
		unbindTableElement: vi.fn(),
	};
}

describe("reading mode integration", () => {
	it("clears bindings outside preview mode and rebinds the active preview note", () => {
		const owner = {} as Component;
		const controller = createReadingModeController();
		// 阅读模式下主要关心当前预览根节点里的表格集合。

		document.body.innerHTML = `
			<div id="note-a" class="markdown-preview-view markdown-rendered">
				<table id="a1"><tr><td>A1</td></tr></table>
				<div><table id="a2"><tr><td>A2</td><td>B2</td></tr></table></div>
			</div>
			<div id="note-b" class="markdown-preview-view markdown-rendered">
				<table id="b1"><tr><td>B1</td><td>C1</td></tr></table>
			</div>
		`;

		const noteA = document.getElementById("note-a");
		const noteB = document.getElementById("note-b");
		const firstATable = document.getElementById("a1");
		const secondATable = document.getElementById("a2");
		const noteBTable = document.getElementById("b1");

		expect(noteA).toBeInstanceOf(HTMLElement);
		expect(noteB).toBeInstanceOf(HTMLElement);
		expect(firstATable).toBeInstanceOf(HTMLTableElement);
		expect(secondATable).toBeInstanceOf(HTMLTableElement);
		expect(noteBTable).toBeInstanceOf(HTMLTableElement);

		let visibleTables = syncActiveReadingModeTables({
			owner,
			controller,
			viewMode: "preview",
			filePath: "Beautiful Table.md",
			renderedRoot: noteA as HTMLElement,
			tableLineStarts: [4, 12],
			visibleTables: new Set<HTMLTableElement>(),
		});

		expect(controller.bindTableElement).toHaveBeenCalledTimes(2);
			expect(controller.bindTableElement).toHaveBeenNthCalledWith(
				1,
				owner,
				firstATable,
				expect.objectContaining({
					key: buildPrimaryTableKey("Beautiful Table.md", 4, 0),
					filePath: "Beautiful Table.md",
					tableIndex: 0,
					lineStart: 4,
				columnCount: 1,
				mode: "reading",
			}),
		);
			expect(controller.bindTableElement).toHaveBeenNthCalledWith(
				2,
				owner,
				secondATable,
				expect.objectContaining({
					key: buildPrimaryTableKey("Beautiful Table.md", 12, 1),
					filePath: "Beautiful Table.md",
					tableIndex: 1,
					lineStart: 12,
				columnCount: 2,
				mode: "reading",
			}),
		);
		expect(visibleTables.size).toBe(2);

		visibleTables = syncActiveReadingModeTables({
			owner,
			controller,
			viewMode: "source",
			filePath: "Beautiful Table.md",
			renderedRoot: noteA as HTMLElement,
			tableLineStarts: [4, 12],
			visibleTables,
		});

		expect(visibleTables.size).toBe(0);
		expect(controller.unbindTableElement).toHaveBeenCalledTimes(2);

		visibleTables = syncActiveReadingModeTables({
			owner,
			controller,
			viewMode: "preview",
			filePath: "Other Note.md",
			renderedRoot: noteB as HTMLElement,
			tableLineStarts: [3],
			visibleTables,
		});

		expect(visibleTables.size).toBe(1);
		expect(controller.bindTableElement).toHaveBeenCalledTimes(3);
			expect(controller.bindTableElement).toHaveBeenNthCalledWith(
				3,
				owner,
				noteBTable,
				expect.objectContaining({
					key: buildPrimaryTableKey("Other Note.md", 3, 0),
					filePath: "Other Note.md",
					tableIndex: 0,
					lineStart: 3,
				columnCount: 2,
				mode: "reading",
			}),
		);

		visibleTables = syncActiveReadingModeTables({
			owner,
			controller,
			viewMode: "preview",
			filePath: "Beautiful Table.md",
			renderedRoot: noteA as HTMLElement,
			tableLineStarts: [4, 12],
			visibleTables,
		});

		expect(controller.bindTableElement).toHaveBeenCalledTimes(5);
		expect(controller.unbindTableElement).toHaveBeenCalledTimes(3);
		expect(visibleTables.size).toBe(2);
	});

	it("clears previous bindings when the rendered root disappears", () => {
		const owner = {} as Component;
		const controller = createReadingModeController();
		const firstTable = document.createElement("table");
		const secondTable = document.createElement("table");
		const visibleTables = new Set([firstTable, secondTable]);

		const nextVisibleTables = syncActiveReadingModeTables({
			owner,
			controller,
			viewMode: "preview",
			filePath: "Beautiful Table.md",
			renderedRoot: null,
			tableLineStarts: [4, 12],
			visibleTables,
		});

		expect(nextVisibleTables.size).toBe(0);
		expect(controller.unbindTableElement).toHaveBeenCalledTimes(2);
		expect(controller.bindTableElement).not.toHaveBeenCalled();
	});
});
