// @vitest-environment jsdom

import {Text} from "@codemirror/state";
import {describe, expect, it, vi} from "vitest";
import {
	getLivePreviewPositionTarget,
	handleLivePreviewFileSwitch,
	matchResolvedLivePreviewTables,
	normalizeLivePreviewDocPosition,
	resolveLivePreviewTableBlock,
	syncMatchedLivePreviewTables,
} from "../../src/modes/live-preview-utils";
import {getMarkdownTableBlocks} from "../../src/markdown/markdown-table";

describe("live preview utils", () => {
	describe("position resolution", () => {
		it("uses the table widget container as the position target when available", () => {
			document.body.innerHTML = `
				<div class="cm-embed-block cm-table-widget markdown-rendered" id="widget">
					<table id="table"></table>
				</div>
			`;

			const table = document.getElementById("table");
			const widget = document.getElementById("widget");

			expect(table).toBeInstanceOf(HTMLTableElement);
			expect(widget).toBeInstanceOf(HTMLElement);
			expect(getLivePreviewPositionTarget(table as HTMLTableElement)).toBe(widget);
		});

		it("drops invalid dom positions outside the current document length", () => {
			expect(normalizeLivePreviewDocPosition(10, 20)).toBe(10);
			expect(normalizeLivePreviewDocPosition(21, 20)).toBeNull();
			expect(normalizeLivePreviewDocPosition(-1, 20)).toBeNull();
		});
	});

	describe("table matching", () => {
		it("binds only tables that resolve to a current document block", () => {
			const strayTable = document.createElement("table");
			const firstTable = document.createElement("table");
			const secondTable = document.createElement("table");
			const blocks = [
				{index: 0, startLine: 3},
				{index: 1, startLine: 14},
			];

			const matches = matchResolvedLivePreviewTables(
				[strayTable, firstTable, secondTable],
				(tableEl) => {
					if (tableEl === strayTable) {
						return null;
					}

					return tableEl === firstTable ? blocks[0] : blocks[1];
				},
				(block) => block.index,
			);

			expect(matches).toHaveLength(2);
			expect(matches[0]?.tableEl).toBe(firstTable);
			expect(matches[0]?.block.index).toBe(0);
			expect(matches[1]?.tableEl).toBe(secondTable);
			expect(matches[1]?.block.index).toBe(1);
		});

		it("deduplicates tables that resolve to the same markdown block", () => {
			const firstTable = document.createElement("table");
			const duplicateTable = document.createElement("table");
			const secondTable = document.createElement("table");
			const blocks = [
				{index: 0, startLine: 3},
				{index: 1, startLine: 14},
			];

			const matches = matchResolvedLivePreviewTables(
				[firstTable, duplicateTable, secondTable],
				(tableEl) => {
					if (tableEl === secondTable) {
						return blocks[1];
					}

					return blocks[0];
				},
				(block) => block.index,
			);

			expect(matches).toHaveLength(2);
			expect(matches[0]?.tableEl).toBe(firstTable);
			expect(matches[0]?.block.index).toBe(0);
			expect(matches[1]?.tableEl).toBe(secondTable);
			expect(matches[1]?.block.index).toBe(1);
		});

		it("keeps current document table matches when a stale widget position is out of range", () => {
			// 这里故意混入一个来自旧文档的越界 widget。
			const source = [
				"# 表格测试",
				"",
				"| 姓名 | 年龄 | 部门 | 入职日期 | 备注 |",
				"| --- | --- | --- | --- | --- |",
				"| 张三 | 18 | 产品 | 2023-01-15 | |",
				"| 李四 | 32 | 研发 | 2022-08-20 | |",
				"| 王五 | 25 | 设计 | 2024-03-10 | |",
				"| 赵六 | 30 | 运营 | 2021-11-05 | |",
				"",
				"---",
				"T",
				"",
				"| 项目 | 状态 | 优先级 |",
				"| --- | --- | --- |",
				"| 需求分析 | 已完成 | 高 |",
				"| 技术设计 | 进行中 | 高 |",
				"| 编码实现 | 未开始 | 中 |",
				"| 测试验收 | 未开始 | 低 |",
				"| | | |",
			].join("\n");
			const doc = Text.of(source.split("\n"));
			const blocks = getMarkdownTableBlocks(doc);
			const staleTable = document.createElement("table");
			const firstTable = document.createElement("table");
			const secondTable = document.createElement("table");

			const matches = matchResolvedLivePreviewTables(
				[staleTable, firstTable, secondTable],
				(tableEl) => {
					if (tableEl === staleTable) {
						return resolveLivePreviewTableBlock(doc, blocks, 494);
					}

					if (tableEl === firstTable) {
						return resolveLivePreviewTableBlock(doc, blocks, doc.line(3).from);
					}

					return resolveLivePreviewTableBlock(doc, blocks, doc.line(13).from);
				},
				(block) => block.index,
			);

			expect(matches).toHaveLength(2);
			expect(matches[0]?.tableEl).toBe(firstTable);
			expect(matches[0]?.block).toMatchObject({index: 0, startLine: 3});
			expect(matches[1]?.tableEl).toBe(secondTable);
			expect(matches[1]?.block).toMatchObject({index: 1, startLine: 13});
		});
	});

	describe("file switch handling", () => {
		it("clears old visible tables before a new file binds", () => {
			const firstTable = document.createElement("table");
			const secondTable = document.createElement("table");
			const visibleTables = new Set([firstTable, secondTable]);
			const unbindTable = vi.fn();

			const shouldDefer = handleLivePreviewFileSwitch(
				"Beautiful Table.md",
				"Other Note.md",
				visibleTables,
				unbindTable,
			);

			expect(shouldDefer).toBe(true);
			expect(unbindTable).toHaveBeenCalledTimes(2);
			expect(visibleTables.size).toBe(0);
		});

		it("rebinds only current tables across file switches in live preview", () => {
			// 这个场景对应之前真实遇到的 A → B → A 切换 bug。
			const noteASource = [
			"# A",
			"",
			"| 姓名 | 年龄 |",
			"| --- | --- |",
			"| 张三 | 18 |",
			"",
			"| 项目 | 状态 |",
			"| --- | --- |",
			"| 开发 | 进行中 |",
		].join("\n");
			const noteBSource = [
			"# B",
			"",
			"| 城市 | 天气 |",
			"| --- | --- |",
			"| 上海 | 晴 |",
		].join("\n");
			const noteADoc = Text.of(noteASource.split("\n"));
			const noteBDoc = Text.of(noteBSource.split("\n"));
			const noteABlocks = getMarkdownTableBlocks(noteADoc);
			const noteBBlocks = getMarkdownTableBlocks(noteBDoc);
			const firstATable = document.createElement("table");
			const secondATable = document.createElement("table");
			const noteBTable = document.createElement("table");
			const staleATable = document.createElement("table");
			const reboundFirstATable = document.createElement("table");
			const reboundSecondATable = document.createElement("table");
			const visibleTables = new Set<HTMLTableElement>();
			const bindTable = vi.fn();
			const unbindTable = vi.fn();

			const initialMatches = matchResolvedLivePreviewTables(
				[firstATable, secondATable],
				(tableEl) =>
					resolveLivePreviewTableBlock(
						noteADoc,
						noteABlocks,
						tableEl === firstATable ? noteADoc.line(3).from : noteADoc.line(7).from,
					),
				(block) => block.index,
			);

			syncMatchedLivePreviewTables(
				initialMatches,
				visibleTables,
				(tableEl, block) => bindTable(tableEl, "Beautiful Table.md", block.index),
				unbindTable,
			);

			expect(bindTable).toHaveBeenNthCalledWith(
				1,
				firstATable,
				"Beautiful Table.md",
				0,
			);
			expect(bindTable).toHaveBeenNthCalledWith(
				2,
				secondATable,
				"Beautiful Table.md",
				1,
			);
			expect(visibleTables).toEqual(new Set([firstATable, secondATable]));

			const switchedToB = handleLivePreviewFileSwitch(
				"Beautiful Table.md",
				"Other Table.md",
				visibleTables,
				unbindTable,
			);

			expect(switchedToB).toBe(true);
			expect(visibleTables.size).toBe(0);
			expect(unbindTable).toHaveBeenCalledTimes(2);
			expect(unbindTable).toHaveBeenNthCalledWith(1, firstATable);
			expect(unbindTable).toHaveBeenNthCalledWith(2, secondATable);

			const noteBMatches = matchResolvedLivePreviewTables(
				[noteBTable],
				() => resolveLivePreviewTableBlock(noteBDoc, noteBBlocks, noteBDoc.line(3).from),
				(block) => block.index,
			);

			syncMatchedLivePreviewTables(
				noteBMatches,
				visibleTables,
				(tableEl, block) => bindTable(tableEl, "Other Table.md", block.index),
				unbindTable,
			);

			expect(bindTable).toHaveBeenNthCalledWith(3, noteBTable, "Other Table.md", 0);
			expect(visibleTables).toEqual(new Set([noteBTable]));

			const switchedBackToA = handleLivePreviewFileSwitch(
				"Other Table.md",
				"Beautiful Table.md",
				visibleTables,
				unbindTable,
			);

			expect(switchedBackToA).toBe(true);
			expect(visibleTables.size).toBe(0);
			expect(unbindTable).toHaveBeenCalledTimes(3);
			expect(unbindTable).toHaveBeenNthCalledWith(3, noteBTable);

			const reboundMatches = matchResolvedLivePreviewTables(
				[staleATable, reboundFirstATable, reboundSecondATable],
				(tableEl) => {
					if (tableEl === staleATable) {
						return resolveLivePreviewTableBlock(noteADoc, noteABlocks, 999);
					}

					return resolveLivePreviewTableBlock(
						noteADoc,
						noteABlocks,
						tableEl === reboundFirstATable
							? noteADoc.line(3).from
							: noteADoc.line(7).from,
					);
				},
				(block) => block.index,
			);

			const reboundSeenTables = syncMatchedLivePreviewTables(
				reboundMatches,
				visibleTables,
				(tableEl, block) => bindTable(tableEl, "Beautiful Table.md", block.index),
				unbindTable,
			);

			expect(reboundMatches).toHaveLength(2);
			expect(reboundSeenTables).toEqual(
				new Set([reboundFirstATable, reboundSecondATable]),
			);
			expect(bindTable).toHaveBeenNthCalledWith(
				4,
				reboundFirstATable,
				"Beautiful Table.md",
				0,
			);
			expect(bindTable).toHaveBeenNthCalledWith(
				5,
				reboundSecondATable,
				"Beautiful Table.md",
				1,
			);
			expect(visibleTables).toEqual(
				new Set([reboundFirstATable, reboundSecondATable]),
			);
			expect(unbindTable).toHaveBeenCalledTimes(3);
		});
	});
});
