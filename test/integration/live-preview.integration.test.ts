// @vitest-environment jsdom

import {Text} from "@codemirror/state";
import type {Component} from "obsidian";
import {describe, expect, it, vi} from "vitest";
import {syncLivePreviewTables} from "../../src/modes/live-preview-utils";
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

function createLivePreviewController() {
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

function createTable(columnCount: number): HTMLTableElement {
	const table = document.createElement("table");
	const row = table.insertRow();

	for (let index = 0; index < columnCount; index += 1) {
		row.insertCell().textContent = `cell-${index}`;
	}

	return table;
}

describe("live preview integration", () => {
	it("rebinds current widgets across note switches and ignores stale positions", () => {
		const owner = {} as Component;
		const controller = createLivePreviewController();
		// 这里模拟真实的 A → B → A 切换过程。
		const noteADoc = Text.of([
			"# A",
			"",
			"| 姓名 | 年龄 |",
			"| --- | --- |",
			"| 张三 | 18 |",
			"",
			"| 项目 | 状态 |",
			"| --- | --- |",
			"| 开发 | 进行中 |",
		]);
		const noteBDoc = Text.of([
			"# B",
			"",
			"| 城市 | 天气 |",
			"| --- | --- |",
			"| 上海 | 晴 |",
		]);
		const firstATable = createTable(2);
		const secondATable = createTable(2);
		const noteBTable = createTable(2);
		const staleATable = createTable(2);
		const reboundFirstATable = createTable(2);
		const reboundSecondATable = createTable(2);
		const visibleTables = new Set<HTMLTableElement>();

		let syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: noteADoc,
			filePath: "Beautiful Table.md",
			previousFilePath: null,
			tables: [firstATable, secondATable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === firstATable ? noteADoc.line(3).from : noteADoc.line(7).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(visibleTables).toEqual(new Set([firstATable, secondATable]));
		expect(controller.bindTableElement).toHaveBeenCalledTimes(2);
			expect(controller.bindTableElement).toHaveBeenNthCalledWith(
				1,
				owner,
				firstATable,
				expect.objectContaining({
					key: buildPrimaryTableKey("Beautiful Table.md", 3, 0),
					filePath: "Beautiful Table.md",
					tableIndex: 0,
					lineStart: 3,
					columnCount: 2,
				mode: "live-preview",
			}),
		);
			expect(controller.bindTableElement).toHaveBeenNthCalledWith(
				2,
				owner,
				secondATable,
				expect.objectContaining({
					key: buildPrimaryTableKey("Beautiful Table.md", 7, 1),
					filePath: "Beautiful Table.md",
					tableIndex: 1,
					lineStart: 7,
					columnCount: 2,
				mode: "live-preview",
			}),
		);

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: noteBDoc,
			filePath: "Other Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [noteBTable],
			visibleTables,
			resolvePosition: () => noteBDoc.line(3).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(true);
		expect(visibleTables.size).toBe(0);
		expect(controller.unbindTableElement).toHaveBeenCalledTimes(2);
		expect(controller.bindTableElement).toHaveBeenCalledTimes(2);

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: noteBDoc,
			filePath: "Other Table.md",
			previousFilePath: syncResult.nextFilePath,
			tables: [noteBTable],
			visibleTables,
			resolvePosition: () => noteBDoc.line(3).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(visibleTables).toEqual(new Set([noteBTable]));
		expect(controller.bindTableElement).toHaveBeenCalledTimes(3);
			expect(controller.bindTableElement).toHaveBeenNthCalledWith(
				3,
				owner,
				noteBTable,
				expect.objectContaining({
					key: buildPrimaryTableKey("Other Table.md", 3, 0),
					filePath: "Other Table.md",
					tableIndex: 0,
					lineStart: 3,
					columnCount: 2,
				mode: "live-preview",
			}),
		);

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: noteADoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Other Table.md",
			tables: [staleATable, reboundFirstATable, reboundSecondATable],
			visibleTables,
			resolvePosition: (tableEl) => {
				if (tableEl === staleATable) {
					return 999;
				}

				return tableEl === reboundFirstATable
					? noteADoc.line(3).from
					: noteADoc.line(7).from;
			},
		});

		expect(syncResult.deferredForFileSwitch).toBe(true);
		expect(visibleTables.size).toBe(0);
		expect(controller.unbindTableElement).toHaveBeenCalledTimes(3);
		expect(controller.unbindTableElement).toHaveBeenNthCalledWith(3, noteBTable);

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: noteADoc,
			filePath: "Beautiful Table.md",
			previousFilePath: syncResult.nextFilePath,
			tables: [staleATable, reboundFirstATable, reboundSecondATable],
			visibleTables,
			resolvePosition: (tableEl) => {
				if (tableEl === staleATable) {
					return 999;
				}

				return tableEl === reboundFirstATable
					? noteADoc.line(3).from
					: noteADoc.line(7).from;
			},
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(syncResult.seenTables).toEqual(
			new Set([reboundFirstATable, reboundSecondATable]),
		);
		expect(visibleTables).toEqual(
			new Set([reboundFirstATable, reboundSecondATable]),
		);
		expect(controller.bindTableElement).toHaveBeenCalledTimes(5);
			expect(controller.bindTableElement).toHaveBeenNthCalledWith(
				4,
				owner,
				reboundFirstATable,
				expect.objectContaining({
					key: buildPrimaryTableKey("Beautiful Table.md", 3, 0),
					filePath: "Beautiful Table.md",
					tableIndex: 0,
					lineStart: 3,
					columnCount: 2,
				mode: "live-preview",
			}),
		);
			expect(controller.bindTableElement).toHaveBeenNthCalledWith(
				5,
				owner,
				reboundSecondATable,
				expect.objectContaining({
					key: buildPrimaryTableKey("Beautiful Table.md", 7, 1),
					filePath: "Beautiful Table.md",
					tableIndex: 1,
					lineStart: 7,
					columnCount: 2,
				mode: "live-preview",
			}),
		);
	});

	it("requests a retry when widgets outnumber resolvable current tables", () => {
		const owner = {} as Component;
		const controller = createLivePreviewController();
		const doc = Text.of([
			"# Retry",
			"",
			"| 姓名 | 年龄 |",
			"| --- | --- |",
			"| 张三 | 18 |",
			"",
			"| 城市 | 天气 |",
			"| --- | --- |",
			"| 上海 | 晴 |",
		]);
		const staleTable = createTable(2);
		const firstTable = createTable(2);
		const visibleTables = new Set<HTMLTableElement>();

		const syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc,
			filePath: "Retry.md",
			previousFilePath: null,
			tables: [staleTable, firstTable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === staleTable ? 999 : doc.line(3).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(true);
		expect(syncResult.seenTables).toEqual(new Set([firstTable]));
		expect(visibleTables).toEqual(new Set([firstTable]));
		expect(controller.bindTableElement).toHaveBeenCalledTimes(1);
		expect(controller.unbindTableElement).not.toHaveBeenCalled();
	});
});
