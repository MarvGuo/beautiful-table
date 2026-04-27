// @vitest-environment jsdom

import {afterEach, beforeAll, beforeEach, describe, expect, it, vi} from "vitest";
import {BeautifulTableBindingStore} from "../../src/core/table-binding-store";
import {buildTableKey as buildPrimaryTableKey} from "../../src/styles/table-style";

function installObsidianDomHelpers(): void {
	const elementPrototype = Element.prototype as Element & {
		addClass?: (...classNames: string[]) => void;
		removeClass?: (...classNames: string[]) => void;
	};

	elementPrototype.addClass ??= function (...classNames: string[]): void {
		this.classList.add(...classNames);
	};

	elementPrototype.removeClass ??= function (...classNames: string[]): void {
		this.classList.remove(...classNames);
	};
}

function createTableFromColumns(headers: string[], values: string[]): HTMLTableElement {
	const table = document.createElement("table");
	const header = table.createTHead().insertRow();
	const body = table.createTBody().insertRow();

	for (let index = 0; index < headers.length; index += 1) {
		header.insertCell().textContent = headers[index] ?? "";
		body.insertCell().textContent = values[index] ?? "";
	}

	return table;
}

function setVisibleText(element: HTMLElement, text: string): void {
	Object.defineProperty(element, "innerText", {
		configurable: true,
		value: text,
	});
}

beforeAll(() => {
	installObsidianDomHelpers();
});

beforeEach(() => {
	vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
		callback(0);
		return 1;
	});
	vi.stubGlobal("cancelAnimationFrame", () => undefined);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("table binding store", () => {
	describe("binding lifecycle", () => {
		it("ignores stale unbinds after the same element is rebound", () => {
			const store = new BeautifulTableBindingStore();
			const table = document.createElement("table");
			const owner = {
				register: vi.fn(),
				registerDomEvent: vi.fn(),
			};
			const firstKey = buildPrimaryTableKey("Beautiful Table.md", 3, 0);
			const secondKey = buildPrimaryTableKey("Other Note.md", 2, 0);

			const firstVersion = store.bindTableElement(
				owner as never,
				table,
				{
					key: firstKey,
					filePath: "Beautiful Table.md",
					tableIndex: 0,
					lineStart: 3,
					columnCount: 5,
					element: table,
					mode: "reading",
				},
				vi.fn(),
			);
			const secondVersion = store.bindTableElement(
				owner as never,
				table,
				{
					key: secondKey,
					filePath: "Other Note.md",
					tableIndex: 0,
					lineStart: 2,
					columnCount: 3,
					element: table,
					mode: "reading",
				},
				vi.fn(),
			);

			expect(store.unbindTableElementIfVersionMatches(table, firstVersion)).toBeNull();
			expect(store.getBinding(table)?.key).toBe(secondKey);
			expect(store.unbindTableElementIfVersionMatches(table, secondVersion)?.key)
				.toBe(secondKey);
			expect(store.getBinding(table)).toBeNull();
		});
	});

	describe("selection matching", () => {
		it("finds an existing stable id for the same runtime table", () => {
			const store = new BeautifulTableBindingStore();
			const table = document.createElement("table");
			document.body.append(table);
			const owner = {
				register: vi.fn(),
				registerDomEvent: vi.fn(),
			};
			const key = buildPrimaryTableKey("Beautiful Table.md", 8, 1);

			store.bindTableElement(
				owner as never,
				table,
				{
					stableId: "stable-live-preview",
					key,
					filePath: "Beautiful Table.md",
					tableIndex: 1,
					lineStart: 8,
					columnCount: 2,
					element: table,
					mode: "live-preview",
				},
				vi.fn(),
			);

			expect(
				store.getPreferredStableIdForRuntimeTable("Beautiful Table.md", 8, 1),
			).toBe("stable-live-preview");
			expect(
				store.getPreferredStableIdForRuntimeTable("Beautiful Table.md", 9, 1, 2),
			).toBe("stable-live-preview");
			expect(
				store.getPreferredStableIdForRuntimeTable("Beautiful Table.md", 9, 1, 3),
			).toBeNull();
		});

		it("keeps matching the same table when only the index changes", () => {
			const store = new BeautifulTableBindingStore();
			const table = document.createElement("table");
			document.body.append(table);
			const owner = {
				register: vi.fn(),
				registerDomEvent: vi.fn(),
			};
			const key = buildPrimaryTableKey("Beautiful Table.md", 8, 1);

			store.bindTableElement(
				owner as never,
				table,
				{
					key,
					filePath: "Beautiful Table.md",
					tableIndex: 1,
					lineStart: 8,
					columnCount: 2,
					element: table,
					mode: "reading",
				},
				vi.fn(),
			);

			expect(
				store.getSelectionElement(
					{
						key,
						filePath: "Beautiful Table.md",
						tableIndex: 2,
						lineStart: 8,
						columnCount: 2,
					},
					null,
				),
			).toBe(table);
		});
	});

	describe("native selection cleanup", () => {
		it("clears native widget and cell selection state for inactive tables", () => {
			const store = new BeautifulTableBindingStore();
			const owner = {
				register: vi.fn(),
				registerDomEvent: vi.fn(),
			};
			const activeWidget = document.createElement("div");
			const inactiveWidget = document.createElement("div");
			const activeTable = document.createElement("table");
			const inactiveTable = document.createElement("table");
			const activeRow = activeTable.insertRow();
			const inactiveRow = inactiveTable.insertRow();
			const activeCell = activeRow.insertCell();
			const inactiveCell = inactiveRow.insertCell();

			// 只保留当前活动表格上的原生选中态。
			activeWidget.className = "cm-table-widget is-selected mod-dragging";
			inactiveWidget.className = "cm-table-widget is-selected mod-dragging";
			activeCell.className = "is-selected mod-active-col-handle";
				inactiveCell.className =
					"is-selected mod-active-row-handle mod-active-col-handle mod-dragging start end top bottom";
			activeWidget.append(activeTable);
			inactiveWidget.append(inactiveTable);
			const activeKey = buildPrimaryTableKey("Beautiful Table.md", 3, 0);
			const inactiveKey = buildPrimaryTableKey("Beautiful Table.md", 8, 1);

			store.bindTableElement(
				owner as never,
				activeTable,
				{
					key: activeKey,
					filePath: "Beautiful Table.md",
					tableIndex: 0,
					lineStart: 3,
					columnCount: 1,
					element: activeTable,
					mode: "live-preview",
				},
				vi.fn(),
			);
			store.bindTableElement(
				owner as never,
				inactiveTable,
				{
					key: inactiveKey,
					filePath: "Beautiful Table.md",
					tableIndex: 1,
					lineStart: 8,
					columnCount: 1,
					element: inactiveTable,
					mode: "live-preview",
				},
				vi.fn(),
			);

			store.clearNativeHandleSelectionExcept(activeTable);

			expect(activeWidget.classList.contains("is-selected")).toBe(true);
			expect(activeWidget.classList.contains("mod-dragging")).toBe(true);
			expect(activeCell.classList.contains("is-selected")).toBe(true);
			expect(inactiveWidget.classList.contains("is-selected")).toBe(false);
			expect(inactiveWidget.classList.contains("mod-dragging")).toBe(false);
			expect(inactiveCell.classList.contains("is-selected")).toBe(false);
			expect(inactiveCell.classList.contains("mod-active-row-handle")).toBe(false);
			expect(inactiveCell.classList.contains("mod-active-col-handle")).toBe(false);
			expect(inactiveCell.classList.contains("mod-dragging")).toBe(false);
			expect(inactiveCell.classList.contains("start")).toBe(false);
			expect(inactiveCell.classList.contains("end")).toBe(false);
			expect(inactiveCell.classList.contains("top")).toBe(false);
			expect(inactiveCell.classList.contains("bottom")).toBe(false);
		});
	});

	describe("column order signatures", () => {
		it("detects order changes without committing signatures until requested", () => {
			const store = new BeautifulTableBindingStore();
			const table = createTableFromColumns(["H1", "H2", "H3"], ["R1", "R2", "R3"]);
			const binding = {
				stableId: "stable-table",
				key: buildPrimaryTableKey("Beautiful Table.md", 3, 0),
				filePath: "Beautiful Table.md",
				tableIndex: 0,
				lineStart: 3,
				columnCount: 3,
				element: table,
				mode: "live-preview" as const,
			};

			store.commitColumnSignaturesFromElement(binding.stableId, table);
			table.tHead!.rows[0]!.cells[0]!.textContent = "H2";
			table.tHead!.rows[0]!.cells[1]!.textContent = "H1";
			table.tBodies[0]!.rows[0]!.cells[0]!.textContent = "R2";
			table.tBodies[0]!.rows[0]!.cells[1]!.textContent = "R1";

			const firstChange = store.detectColumnOrderChange(table, binding);
			const secondChange = store.detectColumnOrderChange(table, binding);

			expect(firstChange?.newToOldColumnIndexes).toEqual([1, 0, 2]);
			expect(secondChange?.newToOldColumnIndexes).toEqual([1, 0, 2]);

			store.commitColumnSignatures(binding.stableId, firstChange!.nextSignatures);

			expect(store.detectColumnOrderChange(table, binding)).toBeNull();
		});

		it("uses visible header text when native table handles duplicate header textContent", () => {
			const store = new BeautifulTableBindingStore();
			const table = createTableFromColumns(
				["Item", "Status", "Notes", "Priority"],
				[
					"Requirements",
					"Completed",
					"Long stakeholder approval notes",
					"High",
				],
			);
			const binding = {
				stableId: "stable-table",
				key: buildPrimaryTableKey("Beautiful Table.md", 13, 1),
				filePath: "Beautiful Table.md",
				tableIndex: 1,
				lineStart: 13,
				columnCount: 4,
				element: table,
				mode: "live-preview" as const,
			};

			store.commitColumnSignaturesFromElement(binding.stableId, table);
			table.tHead!.rows[0]!.cells[2]!.textContent = "PriorityPriority";
			table.tHead!.rows[0]!.cells[3]!.textContent = "Notes";
			setVisibleText(table.tHead!.rows[0]!.cells[2]!, "Priority");
			setVisibleText(table.tHead!.rows[0]!.cells[3]!, "Notes");
			table.tBodies[0]!.rows[0]!.cells[2]!.textContent = "High";
			table.tBodies[0]!.rows[0]!.cells[3]!.textContent =
				"Long stakeholder approval notes";

			const change = store.detectColumnOrderChange(table, binding);

			expect(change?.newToOldColumnIndexes).toEqual([0, 1, 3, 2]);
			expect(change?.nextSignatures[2]).toBe("Priority␟High");
			expect(change?.nextSignatures[3]).toBe("Notes␟Long stakeholder approval notes");
		});

		it("detects order changes when both swapped headers contain native drag duplicates", () => {
			const store = new BeautifulTableBindingStore();
			const table = createTableFromColumns(
				["Item", "Status", "Notes", "Priority"],
				[
					"Requirements",
					"Completed",
					"Long stakeholder approval notes",
					"High",
				],
			);
			const binding = {
				stableId: "stable-table",
				key: buildPrimaryTableKey("Beautiful Table.md", 13, 1),
				filePath: "Beautiful Table.md",
				tableIndex: 1,
				lineStart: 13,
				columnCount: 4,
				element: table,
				mode: "live-preview" as const,
			};

			store.commitColumnSignaturesFromElement(binding.stableId, table);
			table.tHead!.rows[0]!.cells[2]!.textContent = "PriorityPriority";
			table.tHead!.rows[0]!.cells[3]!.textContent = "NotesNotes";
			setVisibleText(table.tHead!.rows[0]!.cells[2]!, "Priority");
			setVisibleText(table.tHead!.rows[0]!.cells[3]!, "Notes");
			table.tBodies[0]!.rows[0]!.cells[2]!.textContent = "High";
			table.tBodies[0]!.rows[0]!.cells[3]!.textContent =
				"Long stakeholder approval notes";

			const change = store.detectColumnOrderChange(table, binding);

			expect(change?.newToOldColumnIndexes).toEqual([0, 1, 3, 2]);
			expect(change?.nextSignatures).toEqual([
				"Item␟Requirements",
				"Status␟Completed",
				"Priority␟High",
				"Notes␟Long stakeholder approval notes",
			]);
		});

		it("ignores native drag duplicates when visible headers remain in the same order", () => {
			const store = new BeautifulTableBindingStore();
			const table = createTableFromColumns(
				["Item", "Status", "Notes", "Priority"],
				[
					"Requirements",
					"Completed",
					"Long stakeholder approval notes",
					"High",
				],
			);
			const binding = {
				stableId: "stable-table",
				key: buildPrimaryTableKey("Beautiful Table.md", 13, 1),
				filePath: "Beautiful Table.md",
				tableIndex: 1,
				lineStart: 13,
				columnCount: 4,
				element: table,
				mode: "live-preview" as const,
			};

			store.commitColumnSignaturesFromElement(binding.stableId, table);
			table.tHead!.rows[0]!.cells[2]!.textContent = "NotesNotes";
			table.tHead!.rows[0]!.cells[3]!.textContent = "PriorityPriority";
			setVisibleText(table.tHead!.rows[0]!.cells[2]!, "Notes");
			setVisibleText(table.tHead!.rows[0]!.cells[3]!, "Priority");

			expect(store.detectColumnOrderChange(table, binding)).toBeNull();
		});
	});
});
