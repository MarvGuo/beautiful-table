// @vitest-environment jsdom

import {Text} from "@codemirror/state";
import type {Component} from "obsidian";
import {afterEach, beforeAll, beforeEach, describe, expect, it, vi} from "vitest";
import {BeautifulTableController} from "../../src/core/table-controller";
import {createIdentityRecordFromDescriptor} from "../../src/identity/table-identity-resolver";
import {syncLivePreviewTables} from "../../src/modes/live-preview-utils";
import {DEFAULT_TABLE_STYLE} from "../../src/styles/table-style";

function installObsidianDomHelpers(): void {
	const elementPrototype = Element.prototype as Element & {
		addClass?: (...classNames: string[]) => void;
		removeClass?: (...classNames: string[]) => void;
		toggleClass?: (className: string, force?: boolean) => void;
		empty?: () => void;
		createEl?: (tagName: string, options?: {cls?: string; text?: string}) => HTMLElement;
	};

	elementPrototype.addClass ??= function (...classNames: string[]): void {
		this.classList.add(...classNames);
	};

	elementPrototype.removeClass ??= function (...classNames: string[]): void {
		this.classList.remove(...classNames);
	};

	elementPrototype.toggleClass ??= function (
		className: string,
		force?: boolean,
	): void {
		this.classList.toggle(className, force);
	};

	elementPrototype.empty ??= function (): void {
		this.replaceChildren();
	};

	elementPrototype.createEl ??= function (
		tagName: string,
		options?: {cls?: string; text?: string},
	): HTMLElement {
		const element = document.createElement(tagName);
		if (options?.cls) {
			element.className = options.cls;
		}
		if (options?.text) {
			element.textContent = options.text;
		}
		this.append(element);
		return element;
	};
}

function createOwner() {
	return {
		register: () => undefined,
		registerDomEvent: () => undefined,
	} as unknown as Component;
}

function createController() {
	const saveData = vi.fn(async () => undefined);
	const host = {
		app: {
			workspace: {
				getLeavesOfType: () => [],
				revealLeaf: async () => undefined,
				getRightLeaf: () => null,
				getActiveViewOfType: () => null,
			},
			vault: {
				getAbstractFileByPath: () => null,
			},
			metadataCache: {
				getFileCache: () => null,
			},
		},
		loadData: async () => ({
			language: "zh",
			defaultStyle: DEFAULT_TABLE_STYLE,
			tableStyles: {},
			tableStylesById: {},
			tableIdentityRecords: [],
		}),
		saveData,
	};

	return {
		controller: new BeautifulTableController(host as never),
		saveData,
	};
}

function createTable(
	headers: string[],
	rows: string[][],
): HTMLTableElement {
	const table = document.createElement("table");
	const headerRow = table.createTHead().insertRow();

	for (const header of headers) {
		headerRow.insertCell().textContent = header;
	}

	for (const rowValues of rows) {
		const row = table.createTBody().insertRow();
		for (const value of rowValues) {
			row.insertCell().textContent = value;
		}
	}

	return table;
}

beforeAll(() => {
	installObsidianDomHelpers();
});

beforeEach(() => {
	document.body.innerHTML = "";
	vi.stubGlobal("createEl", (tagName: string) => document.createElement(tagName));
	vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
		font: "",
		measureText: (text: string) => ({
			width: text.length * 8,
			actualBoundingBoxLeft: 0,
			actualBoundingBoxRight: text.length * 8,
		}),
	} as unknown as CanvasRenderingContext2D);
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe("live preview controller integration", () => {
	it("keeps the selected stable id when a column reorder rebuilds the widget", async () => {
		const owner = createOwner();
		const {controller} = createController();
		await controller.loadSettings();

		const initialDoc = Text.of([
			"# Staff",
			"",
			"| Name | Age | Notes |",
			"| --- | --- | --- |",
			"| Michael | 32 | Lead |",
		]);
		const reorderedDoc = Text.of([
			"# Staff",
			"",
			"| Age | Name | Notes |",
			"| --- | --- | --- |",
			"| 32 | Michael | Lead |",
		]);
		const visibleTables = new Set<HTMLTableElement>();
		const initialTable = createTable(["Name", "Age", "Notes"], [["Michael", "32", "Lead"]]);

		syncLivePreviewTables({
			owner,
			controller,
			doc: initialDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: null,
			tables: [initialTable],
			visibleTables,
			resolvePosition: () => initialDoc.line(3).from,
		});

		const selectedStableId = controller.getBoundTableStableId(initialTable);
		expect(selectedStableId).toBeTruthy();
		controller.settings.tableStylesById[selectedStableId!] = {
			...DEFAULT_TABLE_STYLE,
			columnWidths: ["120px", "80px", "260px"],
		};
		await controller.selectTable(
			controller.createTableSelection(
				"Beautiful Table.md",
				0,
				3,
				3,
				initialTable,
				{preferredStableId: selectedStableId!},
			),
			{focusSidebar: false},
		);

		const staleTable = createTable(["Age", "Name", "Notes"], [["32", "Michael", "Lead"]]);
		const staleDescriptor = controller.buildTableIdentityDescriptor(
			"Beautiful Table.md",
			3,
			0,
			staleTable,
			"Beautiful Table.md::line:3",
		);
		controller.settings.tableIdentityRecords.unshift(
			createIdentityRecordFromDescriptor(staleDescriptor, "stable-stale", 1),
		);
		controller.settings.tableStylesById["stable-stale"] = {
			...DEFAULT_TABLE_STYLE,
			columnWidths: ["64px", "64px", "64px"],
		};

		const rebuiltTable = createTable(["Age", "Name", "Notes"], [["32", "Michael", "Lead"]]);
		syncLivePreviewTables({
			owner,
			controller,
			doc: reorderedDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [rebuiltTable],
			visibleTables,
			resolvePosition: () => reorderedDoc.line(3).from,
		});

		expect(controller.getBoundTableStableId(rebuiltTable)).toBe(selectedStableId);
		expect(
			controller.settings.tableStylesById[selectedStableId!]?.columnWidths,
		).toEqual(["80px", "120px", "260px"]);
		expect(rebuiltTable.style.width).toBe("460px");
	});

	it("keeps persistent duplicate widgets on their original stable ids during ambiguous reordering", async () => {
		const owner = createOwner();
		const {controller} = createController();
		await controller.loadSettings();

		const initialDoc = Text.of([
			"# A",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
		]);
		const cutDoc = Text.of([
			"# A",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
		]);
		const pastedDoc = Text.of([
			"# A",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
		]);
		const initialFirstTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const persistentSecondTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const persistentThirdTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const pastedFirstTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const visibleTables = new Set<HTMLTableElement>();

		let syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: initialDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: null,
			tables: [initialFirstTable, persistentSecondTable, persistentThirdTable],
			visibleTables,
			resolvePosition: (tableEl) => {
				if (tableEl === initialFirstTable) {
					return initialDoc.line(3).from;
				}

				return tableEl === persistentSecondTable
					? initialDoc.line(7).from
					: initialDoc.line(11).from;
			},
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		const secondSelection = controller.createTableSelection(
			"Beautiful Table.md",
			1,
			7,
			2,
			persistentSecondTable,
		);
		const thirdSelection = controller.createTableSelection(
			"Beautiful Table.md",
			2,
			11,
			2,
			persistentThirdTable,
		);
		await controller.updateTableStyle(secondSelection.stableId, {
			borderRadius: 12,
			columnWidths: ["180px", "120px"],
			compact: false,
		});
		expect(persistentSecondTable.style.width).toBe("300px");
		expect(persistentThirdTable.style.width).toBe("");

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: cutDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [persistentSecondTable, persistentThirdTable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === persistentSecondTable ? cutDoc.line(3).from : cutDoc.line(7).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(controller.getBoundTableStableId(persistentSecondTable)).toBe(secondSelection.stableId);
		expect(controller.getBoundTableStableId(persistentThirdTable)).toBe(thirdSelection.stableId);
		expect(persistentSecondTable.style.width).toBe("300px");
		expect(persistentThirdTable.style.width).toBe("");

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: pastedDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [persistentSecondTable, persistentThirdTable, pastedFirstTable],
			visibleTables,
			resolvePosition: (tableEl) => {
				if (tableEl === persistentSecondTable) {
					return pastedDoc.line(3).from;
				}

				return tableEl === persistentThirdTable
					? pastedDoc.line(7).from
					: pastedDoc.line(11).from;
			},
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(controller.getBoundTableStableId(persistentSecondTable)).toBe(secondSelection.stableId);
		expect(controller.getBoundTableStableId(persistentThirdTable)).toBe(thirdSelection.stableId);
		expect(controller.getBoundTableStableId(pastedFirstTable)).not.toBe(secondSelection.stableId);
		expect(persistentSecondTable.style.width).toBe("300px");
		expect(persistentThirdTable.style.width).toBe("");
		expect(pastedFirstTable.style.width).toBe("");
	});

	it("keeps duplicate tables bound to their own styles when a leading twin is removed and pasted back", async () => {
		const owner = createOwner();
		const {controller} = createController();
		await controller.loadSettings();

		const initialDoc = Text.of([
			"# A",
			"",
			"First section",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"Second section",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"Tail",
		]);
		const cutDoc = Text.of([
			"# A",
			"",
			"First section",
			"",
			"Second section",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"Tail",
		]);
		const pastedDoc = Text.of([
			"# A",
			"",
			"First section",
			"",
			"Second section",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"Tail",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
		]);
		const initialFirstTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const initialSecondTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const cutRemainingTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const pastedRemainingTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const pastedMovedTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const visibleTables = new Set<HTMLTableElement>();

		let syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: initialDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: null,
			tables: [initialFirstTable, initialSecondTable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === initialFirstTable ? initialDoc.line(5).from : initialDoc.line(11).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		const firstSelection = controller.createTableSelection(
			"Beautiful Table.md",
			0,
			5,
			2,
			initialFirstTable,
		);
		const secondSelection = controller.createTableSelection(
			"Beautiful Table.md",
			1,
			11,
			2,
			initialSecondTable,
		);
		await controller.updateTableStyle(secondSelection.stableId, {
			borderRadius: 13,
			columnWidths: ["180px", "120px"],
			compact: false,
		});
		expect(initialSecondTable.style.width).toBe("300px");
		expect(initialFirstTable.style.width).toBe("");

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: cutDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [cutRemainingTable],
			visibleTables,
			resolvePosition: () => cutDoc.line(7).from,
		});

		const cutSelection = controller.createTableSelection(
			"Beautiful Table.md",
			0,
			7,
			2,
			cutRemainingTable,
		);

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(cutSelection.stableId).toBe(secondSelection.stableId);
		expect(cutRemainingTable.style.width).toBe("300px");
		expect(cutRemainingTable.style.getPropertyValue("--beautiful-table-radius")).toBe("13px");
		expect(cutRemainingTable.classList.contains("is-beautiful-compact")).toBe(false);

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: pastedDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [pastedRemainingTable, pastedMovedTable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === pastedRemainingTable ? pastedDoc.line(7).from : pastedDoc.line(13).from,
		});

		const pastedRemainingSelection = controller.createTableSelection(
			"Beautiful Table.md",
			0,
			7,
			2,
			pastedRemainingTable,
		);
		const pastedMovedSelection = controller.createTableSelection(
			"Beautiful Table.md",
			1,
			13,
			2,
			pastedMovedTable,
		);

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(pastedRemainingSelection.stableId).toBe(secondSelection.stableId);
		expect(pastedMovedSelection.stableId).toBe(firstSelection.stableId);
		expect(pastedRemainingTable.style.width).toBe("300px");
		expect(pastedMovedTable.style.width).toBe("");
	});

	it("keeps duplicate tables bound to their own styles across multiple cut-and-paste cycles", async () => {
		const owner = createOwner();
		const {controller} = createController();
		await controller.loadSettings();

		const initialDoc = Text.of([
			"# A",
			"",
			"First section",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"Second section",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"Tail",
		]);
		const cutFirstDoc = Text.of([
			"# A",
			"",
			"First section",
			"",
			"Second section",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"Tail",
		]);
		const pastedFirstDoc = Text.of([
			"# A",
			"",
			"First section",
			"",
			"Second section",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"Tail",
			"",
			"Moved first",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"After moved first",
		]);
		const cutSecondDoc = Text.of([
			"# A",
			"",
			"First section",
			"",
			"Tail",
			"",
			"Moved first",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"After moved first",
		]);
		const pastedSecondBackDoc = Text.of([
			"# A",
			"",
			"Restored second",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"Tail",
			"",
			"Moved first",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"After moved first",
		]);
		const initialFirstTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const initialSecondTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const cutRemainingSecondTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const pastedSecondTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const pastedFirstTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const cutRemainingFirstTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const restoredSecondTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const restoredFirstTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const visibleTables = new Set<HTMLTableElement>();

		let syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: initialDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: null,
			tables: [initialFirstTable, initialSecondTable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === initialFirstTable ? initialDoc.line(5).from : initialDoc.line(11).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		const firstSelection = controller.createTableSelection(
			"Beautiful Table.md",
			0,
			5,
			2,
			initialFirstTable,
		);
		const secondSelection = controller.createTableSelection(
			"Beautiful Table.md",
			1,
			11,
			2,
			initialSecondTable,
		);
		await controller.updateTableStyle(firstSelection.stableId, {
			borderRadius: 11,
			columnWidths: ["160px", "130px"],
		});
		await controller.updateTableStyle(secondSelection.stableId, {
			borderRadius: 15,
			columnWidths: ["180px", "120px"],
			compact: false,
		});

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: cutFirstDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [cutRemainingSecondTable],
			visibleTables,
			resolvePosition: () => cutFirstDoc.line(7).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(controller.getBoundTableStableId(cutRemainingSecondTable)).toBe(
			secondSelection.stableId,
		);
		expect(cutRemainingSecondTable.style.width).toBe("300px");
		expect(cutRemainingSecondTable.style.getPropertyValue("--beautiful-table-radius")).toBe("15px");
		expect(cutRemainingSecondTable.classList.contains("is-beautiful-compact")).toBe(false);

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: pastedFirstDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [pastedSecondTable, pastedFirstTable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === pastedSecondTable ? pastedFirstDoc.line(7).from : pastedFirstDoc.line(15).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(controller.getBoundTableStableId(pastedSecondTable)).toBe(secondSelection.stableId);
		expect(controller.getBoundTableStableId(pastedFirstTable)).toBe(firstSelection.stableId);
		expect(pastedSecondTable.style.width).toBe("300px");
		expect(pastedFirstTable.style.width).toBe("290px");

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: cutSecondDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [cutRemainingFirstTable],
			visibleTables,
			resolvePosition: () => cutSecondDoc.line(9).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(controller.getBoundTableStableId(cutRemainingFirstTable)).toBe(
			firstSelection.stableId,
		);
		expect(cutRemainingFirstTable.style.width).toBe("290px");
		expect(cutRemainingFirstTable.style.getPropertyValue("--beautiful-table-radius")).toBe("11px");

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: pastedSecondBackDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [restoredSecondTable, restoredFirstTable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === restoredSecondTable
					? pastedSecondBackDoc.line(5).from
					: pastedSecondBackDoc.line(13).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(controller.getBoundTableStableId(restoredSecondTable)).toBe(secondSelection.stableId);
		expect(controller.getBoundTableStableId(restoredFirstTable)).toBe(firstSelection.stableId);
		expect(restoredSecondTable.style.width).toBe("300px");
		expect(restoredSecondTable.style.getPropertyValue("--beautiful-table-radius")).toBe("15px");
		expect(restoredSecondTable.classList.contains("is-beautiful-compact")).toBe(false);
		expect(restoredFirstTable.style.width).toBe("290px");
		expect(restoredFirstTable.style.getPropertyValue("--beautiful-table-radius")).toBe("11px");
	});

	it("does not leak identity across files when a table is cut away and later pasted back", async () => {
		const owner = createOwner();
		const {controller} = createController();
		await controller.loadSettings();

		const noteAInitialDoc = Text.of([
			"# A",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
		]);
		const noteBDoc = Text.of([
			"# B",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
		]);
		const noteAReturnedDoc = Text.of([
			"# A",
			"",
			"Back again",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
		]);
		const noteAInitialTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const noteBTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const noteAReturnedTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const visibleTables = new Set<HTMLTableElement>();

		let syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: noteAInitialDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: null,
			tables: [noteAInitialTable],
			visibleTables,
			resolvePosition: () => noteAInitialDoc.line(3).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		const originalSelection = controller.createTableSelection(
			"Beautiful Table.md",
			0,
			3,
			2,
			noteAInitialTable,
		);
		await controller.updateTableStyle(originalSelection.stableId, {
			borderRadius: 14,
			columnWidths: ["180px", "120px"],
			compact: false,
		});
		expect(noteAInitialTable.style.width).toBe("300px");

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

		const noteBSelection = controller.createTableSelection(
			"Other Table.md",
			0,
			3,
			2,
			noteBTable,
		);

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(noteBSelection.stableId).not.toBe(originalSelection.stableId);
		expect(noteBTable.style.width).toBe("");
		expect(noteBTable.style.getPropertyValue("--beautiful-table-radius")).toBe("8px");

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: noteAReturnedDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Other Table.md",
			tables: [noteAReturnedTable],
			visibleTables,
			resolvePosition: () => noteAReturnedDoc.line(5).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(true);
		expect(visibleTables.size).toBe(0);

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: noteAReturnedDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: syncResult.nextFilePath,
			tables: [noteAReturnedTable],
			visibleTables,
			resolvePosition: () => noteAReturnedDoc.line(5).from,
		});

		const returnedSelection = controller.createTableSelection(
			"Beautiful Table.md",
			0,
			5,
			2,
			noteAReturnedTable,
		);

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(returnedSelection.stableId).toBe(originalSelection.stableId);
		expect(noteAReturnedTable.style.width).toBe("300px");
		expect(noteAReturnedTable.style.getPropertyValue("--beautiful-table-radius")).toBe("14px");
		expect(noteAReturnedTable.classList.contains("is-beautiful-compact")).toBe(false);
	});

	it("keeps identical tables bound to the correct styles across note switches", async () => {
		const owner = createOwner();
		const {controller} = createController();
		await controller.loadSettings();

		const noteADoc = Text.of([
			"# A",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
		]);
		const noteBDoc = Text.of([
			"# B",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
		]);
		const firstTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const secondTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const noteBTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const reboundFirstTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const reboundSecondTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const visibleTables = new Set<HTMLTableElement>();

		let syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: noteADoc,
			filePath: "Beautiful Table.md",
			previousFilePath: null,
			tables: [firstTable, secondTable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === firstTable ? noteADoc.line(3).from : noteADoc.line(7).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		const firstSelection = controller.createTableSelection(
			"Beautiful Table.md",
			0,
			3,
			2,
			firstTable,
		);
		const secondSelection = controller.createTableSelection(
			"Beautiful Table.md",
			1,
			7,
			2,
			secondTable,
		);
		await controller.updateTableStyle(secondSelection.stableId, {
			borderRadius: 11,
			columnWidths: ["170px", "110px"],
			compact: false,
		});
		expect(secondTable.style.width).toBe("280px");
		expect(firstTable.style.width).toBe("");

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

		const noteBSelection = controller.createTableSelection(
			"Other Table.md",
			0,
			3,
			2,
			noteBTable,
		);

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(noteBSelection.stableId).not.toBe(secondSelection.stableId);
		expect(noteBTable.style.width).toBe("");

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: noteADoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Other Table.md",
			tables: [reboundFirstTable, reboundSecondTable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === reboundFirstTable ? noteADoc.line(3).from : noteADoc.line(7).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(true);
		expect(visibleTables.size).toBe(0);

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: noteADoc,
			filePath: "Beautiful Table.md",
			previousFilePath: syncResult.nextFilePath,
			tables: [reboundFirstTable, reboundSecondTable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === reboundFirstTable ? noteADoc.line(3).from : noteADoc.line(7).from,
		});

		const reboundFirstSelection = controller.createTableSelection(
			"Beautiful Table.md",
			0,
			3,
			2,
			reboundFirstTable,
		);
		const reboundSecondSelection = controller.createTableSelection(
			"Beautiful Table.md",
			1,
			7,
			2,
			reboundSecondTable,
		);

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(reboundFirstSelection.stableId).toBe(firstSelection.stableId);
		expect(reboundSecondSelection.stableId).toBe(secondSelection.stableId);
		expect(reboundFirstTable.style.width).toBe("");
		expect(reboundSecondTable.style.width).toBe("280px");
		expect(reboundSecondTable.style.getPropertyValue("--beautiful-table-radius")).toBe("11px");
		expect(reboundSecondTable.classList.contains("is-beautiful-compact")).toBe(false);
	});

	it("keeps a cut-and-pasted table styled after moving it later in the same note", async () => {
		const owner = createOwner();
		const {controller} = createController();
		await controller.loadSettings();

		const initialDoc = Text.of([
			"# A",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"| owner | squad |",
			"| --- | --- |",
			"| ada | platform |",
		]);
		const cutDoc = Text.of([
			"# A",
			"",
			"| owner | squad |",
			"| --- | --- |",
			"| ada | platform |",
		]);
		const pastedDoc = Text.of([
			"# A",
			"",
			"| owner | squad |",
			"| --- | --- |",
			"| ada | platform |",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
		]);
		const originalMovedTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const originalAnchorTable = createTable(["owner", "squad"], [["ada", "platform"]]);
		const cutAnchorTable = createTable(["owner", "squad"], [["ada", "platform"]]);
		const pastedAnchorTable = createTable(["owner", "squad"], [["ada", "platform"]]);
		const pastedMovedTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const visibleTables = new Set<HTMLTableElement>();

		let syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: initialDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: null,
			tables: [originalMovedTable, originalAnchorTable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === originalMovedTable ? initialDoc.line(3).from : initialDoc.line(7).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		const originalMovedSelection = controller.createTableSelection(
			"Beautiful Table.md",
			0,
			3,
			2,
			originalMovedTable,
		);
		await controller.updateTableStyle(originalMovedSelection.stableId, {
			borderRadius: 12,
			columnWidths: ["180px", "120px"],
			compact: false,
		});
		expect(originalMovedTable.style.width).toBe("300px");

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: cutDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [cutAnchorTable],
			visibleTables,
			resolvePosition: () => cutDoc.line(3).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(visibleTables).toEqual(new Set([cutAnchorTable]));

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: pastedDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [pastedAnchorTable, pastedMovedTable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === pastedAnchorTable ? pastedDoc.line(3).from : pastedDoc.line(7).from,
		});

		const pastedMovedSelection = controller.createTableSelection(
			"Beautiful Table.md",
			1,
			7,
			2,
			pastedMovedTable,
		);

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(visibleTables).toEqual(new Set([pastedAnchorTable, pastedMovedTable]));
		expect(pastedMovedSelection.stableId).toBe(originalMovedSelection.stableId);
		expect(pastedMovedTable.style.width).toBe("300px");
		expect(pastedMovedTable.style.getPropertyValue("--beautiful-table-radius")).toBe("12px");
		expect(pastedMovedTable.classList.contains("is-beautiful-compact")).toBe(false);
		expect(pastedAnchorTable.style.width).toBe("");
	});

	it("keeps styled identities attached to the correct tables after cut-and-paste reordering", async () => {
		const owner = createOwner();
		const {controller} = createController();
		await controller.loadSettings();

		const initialDoc = Text.of([
			"# A",
			"",
			"| backlog | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"| owner | squad |",
			"| --- | --- |",
			"| ada | platform |",
			"",
			"| region | lead |",
			"| --- | --- |",
			"| east | grace |",
		]);
		const cutDoc = Text.of([
			"# A",
			"",
			"| backlog | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"| owner | squad |",
			"| --- | --- |",
			"| ada | platform |",
		]);
		const pastedDoc = Text.of([
			"# A",
			"",
			"| region | lead |",
			"| --- | --- |",
			"| east | grace |",
			"",
			"| backlog | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"| owner | squad |",
			"| --- | --- |",
			"| ada | platform |",
		]);
		const firstStyledTable = createTable(["backlog", "status"], [["alpha", "doing"]]);
		const anchorTable = createTable(["owner", "squad"], [["ada", "platform"]]);
		const movedStyledTable = createTable(["region", "lead"], [["east", "grace"]]);
		const cutFirstStyledTable = createTable(["backlog", "status"], [["alpha", "doing"]]);
		const cutAnchorTable = createTable(["owner", "squad"], [["ada", "platform"]]);
		const pastedMovedStyledTable = createTable(["region", "lead"], [["east", "grace"]]);
		const pastedFirstStyledTable = createTable(["backlog", "status"], [["alpha", "doing"]]);
		const pastedAnchorTable = createTable(["owner", "squad"], [["ada", "platform"]]);
		const visibleTables = new Set<HTMLTableElement>();

		let syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: initialDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: null,
			tables: [firstStyledTable, anchorTable, movedStyledTable],
			visibleTables,
			resolvePosition: (tableEl) => {
				if (tableEl === firstStyledTable) {
					return initialDoc.line(3).from;
				}

				return tableEl === anchorTable
					? initialDoc.line(7).from
					: initialDoc.line(11).from;
			},
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		const firstStyledSelection = controller.createTableSelection(
			"Beautiful Table.md",
			0,
			3,
			2,
			firstStyledTable,
		);
		const movedStyledSelection = controller.createTableSelection(
			"Beautiful Table.md",
			2,
			11,
			2,
			movedStyledTable,
		);
		await controller.updateTableStyle(firstStyledSelection.stableId, {
			borderRadius: 10,
			columnWidths: ["190px", "130px"],
		});
		await controller.updateTableStyle(movedStyledSelection.stableId, {
			borderRadius: 15,
			columnWidths: ["170px", "110px"],
			compact: false,
		});

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: cutDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [cutFirstStyledTable, cutAnchorTable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === cutFirstStyledTable ? cutDoc.line(3).from : cutDoc.line(7).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(visibleTables).toEqual(new Set([cutFirstStyledTable, cutAnchorTable]));

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: pastedDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [pastedMovedStyledTable, pastedFirstStyledTable, pastedAnchorTable],
			visibleTables,
			resolvePosition: (tableEl) => {
				if (tableEl === pastedMovedStyledTable) {
					return pastedDoc.line(3).from;
				}

				return tableEl === pastedFirstStyledTable
					? pastedDoc.line(7).from
					: pastedDoc.line(11).from;
			},
		});

		const pastedMovedSelection = controller.createTableSelection(
			"Beautiful Table.md",
			0,
			3,
			2,
			pastedMovedStyledTable,
		);
		const pastedFirstSelection = controller.createTableSelection(
			"Beautiful Table.md",
			1,
			7,
			2,
			pastedFirstStyledTable,
		);

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(pastedMovedSelection.stableId).toBe(movedStyledSelection.stableId);
		expect(pastedFirstSelection.stableId).toBe(firstStyledSelection.stableId);
		expect(pastedMovedStyledTable.style.width).toBe("280px");
		expect(pastedMovedStyledTable.style.getPropertyValue("--beautiful-table-radius")).toBe("15px");
		expect(pastedMovedStyledTable.classList.contains("is-beautiful-compact")).toBe(false);
		expect(pastedFirstStyledTable.style.width).toBe("320px");
		expect(pastedFirstStyledTable.style.getPropertyValue("--beautiful-table-radius")).toBe("10px");
		expect(pastedAnchorTable.style.width).toBe("");
	});

	it("keeps a downstream table styled after deleting a leading table and inserting a replacement", async () => {
		const owner = createOwner();
		const {controller} = createController();
		await controller.loadSettings();

		const initialDoc = Text.of([
			"# A",
			"",
			"| legacy | flag |",
			"| --- | --- |",
			"| old | yes |",
			"",
			"| owner | squad |",
			"| --- | --- |",
			"| ada | platform |",
		]);
		const deletedDoc = Text.of([
			"# A",
			"",
			"| owner | squad |",
			"| --- | --- |",
			"| ada | platform |",
		]);
		const reinsertedDoc = Text.of([
			"# A",
			"",
			"| replacement | state |",
			"| --- | --- |",
			"| fresh | new |",
			"",
			"| owner | squad |",
			"| --- | --- |",
			"| ada | platform |",
		]);
		const removedLeadTable = createTable(["legacy", "flag"], [["old", "yes"]]);
		const originalStyledTable = createTable(["owner", "squad"], [["ada", "platform"]]);
		const movedStyledTable = createTable(["owner", "squad"], [["ada", "platform"]]);
		const replacementTable = createTable(["replacement", "state"], [["fresh", "new"]]);
		const reboundStyledTable = createTable(["owner", "squad"], [["ada", "platform"]]);
		const visibleTables = new Set<HTMLTableElement>();

		let syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: initialDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: null,
			tables: [removedLeadTable, originalStyledTable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === removedLeadTable ? initialDoc.line(3).from : initialDoc.line(7).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		const originalStyledSelection = controller.createTableSelection(
			"Beautiful Table.md",
			1,
			7,
			2,
			originalStyledTable,
		);
		await controller.updateTableStyle(originalStyledSelection.stableId, {
			borderRadius: 12,
			columnWidths: ["160px", "140px"],
			compact: false,
		});
		expect(originalStyledTable.style.width).toBe("300px");

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: deletedDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [movedStyledTable],
			visibleTables,
			resolvePosition: () => deletedDoc.line(3).from,
		});

		const movedStyledSelection = controller.createTableSelection(
			"Beautiful Table.md",
			0,
			3,
			2,
			movedStyledTable,
		);

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(visibleTables).toEqual(new Set([movedStyledTable]));
		expect(movedStyledSelection.stableId).toBe(originalStyledSelection.stableId);
		expect(movedStyledTable.style.width).toBe("300px");
		expect(movedStyledTable.style.getPropertyValue("--beautiful-table-radius")).toBe("12px");
		expect(movedStyledTable.classList.contains("is-beautiful-compact")).toBe(false);

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: reinsertedDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [replacementTable, reboundStyledTable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === replacementTable ? reinsertedDoc.line(3).from : reinsertedDoc.line(7).from,
		});

		const reboundStyledSelection = controller.createTableSelection(
			"Beautiful Table.md",
			1,
			7,
			2,
			reboundStyledTable,
		);

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(visibleTables).toEqual(new Set([replacementTable, reboundStyledTable]));
		expect(reboundStyledSelection.stableId).toBe(originalStyledSelection.stableId);
		expect(reboundStyledTable.style.width).toBe("300px");
		expect(reboundStyledTable.style.getPropertyValue("--beautiful-table-radius")).toBe("12px");
		expect(replacementTable.style.width).toBe("");
		expect(replacementTable.style.getPropertyValue("--beautiful-table-radius")).toBe("8px");
	});

	it("does not let a newly inserted table inherit the identity of a deleted table", async () => {
		const owner = createOwner();
		const {controller} = createController();
		await controller.loadSettings();

		const initialDoc = Text.of([
			"# A",
			"",
			"| backlog | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"| owner | squad |",
			"| --- | --- |",
			"| ada | platform |",
		]);
		const deletedDoc = Text.of([
			"# A",
			"",
			"| owner | squad |",
			"| --- | --- |",
			"| ada | platform |",
		]);
		const reinsertedDoc = Text.of([
			"# A",
			"",
			"| region | lead |",
			"| --- | --- |",
			"| east | grace |",
			"",
			"| owner | squad |",
			"| --- | --- |",
			"| ada | platform |",
		]);
		const deletedStyledTable = createTable(["backlog", "status"], [["alpha", "doing"]]);
		const untouchedTable = createTable(["owner", "squad"], [["ada", "platform"]]);
		const movedUntouchedTable = createTable(["owner", "squad"], [["ada", "platform"]]);
		const replacementTable = createTable(["region", "lead"], [["east", "grace"]]);
		const reboundUntouchedTable = createTable(["owner", "squad"], [["ada", "platform"]]);
		const visibleTables = new Set<HTMLTableElement>();

		let syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: initialDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: null,
			tables: [deletedStyledTable, untouchedTable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === deletedStyledTable ? initialDoc.line(3).from : initialDoc.line(7).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		const deletedStyledSelection = controller.createTableSelection(
			"Beautiful Table.md",
			0,
			3,
			2,
			deletedStyledTable,
		);
		await controller.updateTableStyle(deletedStyledSelection.stableId, {
			borderRadius: 14,
			columnWidths: ["180px", "120px"],
			compact: false,
		});
		expect(deletedStyledTable.style.width).toBe("300px");

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: deletedDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [movedUntouchedTable],
			visibleTables,
			resolvePosition: () => deletedDoc.line(3).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(visibleTables).toEqual(new Set([movedUntouchedTable]));

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: reinsertedDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [replacementTable, reboundUntouchedTable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === replacementTable ? reinsertedDoc.line(3).from : reinsertedDoc.line(7).from,
		});

		const replacementSelection = controller.createTableSelection(
			"Beautiful Table.md",
			0,
			3,
			2,
			replacementTable,
		);
		const reboundUntouchedSelection = controller.createTableSelection(
			"Beautiful Table.md",
			1,
			7,
			2,
			reboundUntouchedTable,
		);

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(replacementSelection.stableId).not.toBe(deletedStyledSelection.stableId);
		expect(replacementTable.style.width).toBe("");
		expect(replacementTable.style.getPropertyValue("--beautiful-table-radius")).toBe("8px");
		expect(replacementTable.classList.contains("is-beautiful-compact")).toBe(true);
		expect(reboundUntouchedTable.style.width).toBe("");
		expect(reboundUntouchedSelection.stableId).not.toBe(deletedStyledSelection.stableId);
	});

	it("does not let a similarly shaped replacement table inherit the identity of a deleted table", async () => {
		const owner = createOwner();
		const {controller} = createController();
		await controller.loadSettings();

		const initialDoc = Text.of([
			"# A",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"Original tail note",
			"",
			"| owner | squad |",
			"| --- | --- |",
			"| ada | platform |",
		]);
		const deletedDoc = Text.of([
			"# A",
			"",
			"Original tail note",
			"",
			"| owner | squad |",
			"| --- | --- |",
			"| ada | platform |",
		]);
		const reinsertedDoc = Text.of([
			"# A",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | todo |",
			"",
			"Original tail note",
			"",
			"| owner | squad |",
			"| --- | --- |",
			"| ada | platform |",
		]);
		const deletedStyledTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const untouchedTable = createTable(["owner", "squad"], [["ada", "platform"]]);
		const movedUntouchedTable = createTable(["owner", "squad"], [["ada", "platform"]]);
		const replacementTable = createTable(["task", "status"], [["alpha", "todo"]]);
		const reboundUntouchedTable = createTable(["owner", "squad"], [["ada", "platform"]]);
		const visibleTables = new Set<HTMLTableElement>();

		let syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: initialDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: null,
			tables: [deletedStyledTable, untouchedTable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === deletedStyledTable ? initialDoc.line(3).from : initialDoc.line(9).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		const deletedStyledSelection = controller.createTableSelection(
			"Beautiful Table.md",
			0,
			3,
			2,
			deletedStyledTable,
		);
		await controller.updateTableStyle(deletedStyledSelection.stableId, {
			borderRadius: 14,
			columnWidths: ["180px", "120px"],
			compact: false,
		});
		expect(deletedStyledTable.style.width).toBe("300px");

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: deletedDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [movedUntouchedTable],
			visibleTables,
			resolvePosition: () => deletedDoc.line(5).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: reinsertedDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [replacementTable, reboundUntouchedTable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === replacementTable ? reinsertedDoc.line(3).from : reinsertedDoc.line(9).from,
		});

		const replacementSelection = controller.createTableSelection(
			"Beautiful Table.md",
			0,
			3,
			2,
			replacementTable,
		);
		const reboundUntouchedSelection = controller.createTableSelection(
			"Beautiful Table.md",
			1,
			9,
			2,
			reboundUntouchedTable,
		);

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(replacementSelection.stableId).not.toBe(deletedStyledSelection.stableId);
		expect(replacementTable.style.width).toBe("");
		expect(replacementTable.style.getPropertyValue("--beautiful-table-radius")).toBe("8px");
		expect(replacementTable.classList.contains("is-beautiful-compact")).toBe(true);
		expect(reboundUntouchedSelection.stableId).not.toBe(deletedStyledSelection.stableId);
		expect(reboundUntouchedTable.style.width).toBe("");
	});

	it("keeps an existing table style when a new table is inserted before it in the same note", async () => {
		const owner = createOwner();
		const {controller, saveData} = createController();
		await controller.loadSettings();

		const initialDoc = Text.of([
			"# A",
			"",
			"| backlog | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"| owner | squad |",
			"| --- | --- |",
			"| ada | platform |",
		]);
		const updatedDoc = Text.of([
			"# A",
			"",
			"| inserted | flag |",
			"| --- | --- |",
			"| top | new |",
			"",
			"| backlog | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"| owner | squad |",
			"| --- | --- |",
			"| ada | platform |",
		]);
		const firstTable = createTable(["backlog", "status"], [["alpha", "doing"]]);
		const secondTable = createTable(["owner", "squad"], [["ada", "platform"]]);
		const insertedTable = createTable(["inserted", "flag"], [["top", "new"]]);
		const movedFirstTable = createTable(["backlog", "status"], [["alpha", "doing"]]);
		const movedSecondTable = createTable(["owner", "squad"], [["ada", "platform"]]);
		const visibleTables = new Set<HTMLTableElement>();

		let syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: initialDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: null,
			tables: [firstTable, secondTable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === firstTable ? initialDoc.line(3).from : initialDoc.line(7).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		const originalSelection = controller.createTableSelection(
			"Beautiful Table.md",
			1,
			7,
			2,
			secondTable,
		);
		await controller.updateTableStyle(originalSelection.stableId, {
			compact: false,
			borderRadius: 13,
			columnWidths: ["190px", "130px"],
		});
		expect(secondTable.style.width).toBe("320px");

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: updatedDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [insertedTable, movedFirstTable, movedSecondTable],
			visibleTables,
			resolvePosition: (tableEl) => {
				if (tableEl === insertedTable) {
					return updatedDoc.line(3).from;
				}

				return tableEl === movedFirstTable
					? updatedDoc.line(7).from
					: updatedDoc.line(11).from;
			},
		});

		const movedSelection = controller.createTableSelection(
			"Beautiful Table.md",
			2,
			11,
			2,
			movedSecondTable,
		);

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(movedSelection.stableId).toBe(originalSelection.stableId);
		expect(movedSecondTable.style.width).toBe("320px");
		expect(movedSecondTable.style.getPropertyValue("--beautiful-table-radius")).toBe("13px");
		expect(movedSecondTable.classList.contains("is-beautiful-compact")).toBe(false);
		expect(insertedTable.style.width).toBe("");
		expect(insertedTable.style.getPropertyValue("--beautiful-table-radius")).toBe("8px");

		await controller.selectTable(movedSelection, {focusSidebar: false});

		expect(controller.settings.tableStylesById[movedSelection.stableId]).toMatchObject({
			borderRadius: 13,
			columnWidths: ["190px", "130px"],
			compact: false,
		});
		expect(saveData).toHaveBeenCalledTimes(1);
	});

	it("does not mis-bind downstream table styles after prepending a new table", async () => {
		const owner = createOwner();
		const {controller} = createController();
		await controller.loadSettings();

		const initialDoc = Text.of([
			"# A",
			"",
			"| summary | value |",
			"| --- | --- |",
			"| done | 3 |",
			"",
			"| project | owner |",
			"| --- | --- |",
			"| alpha | ada |",
			"",
			"| region | lead |",
			"| --- | --- |",
			"| east | grace |",
		]);
		const updatedDoc = Text.of([
			"# A",
			"",
			"| inserted | note |",
			"| --- | --- |",
			"| newest | top |",
			"",
			"| summary | value |",
			"| --- | --- |",
			"| done | 3 |",
			"",
			"| project | owner |",
			"| --- | --- |",
			"| alpha | ada |",
			"",
			"| region | lead |",
			"| --- | --- |",
			"| east | grace |",
		]);
		const summaryTable = createTable(["summary", "value"], [["done", "3"]]);
		const projectTable = createTable(["project", "owner"], [["alpha", "ada"]]);
		const regionTable = createTable(["region", "lead"], [["east", "grace"]]);
		const insertedTable = createTable(["inserted", "note"], [["newest", "top"]]);
		const movedSummaryTable = createTable(["summary", "value"], [["done", "3"]]);
		const movedProjectTable = createTable(["project", "owner"], [["alpha", "ada"]]);
		const movedRegionTable = createTable(["region", "lead"], [["east", "grace"]]);
		const visibleTables = new Set<HTMLTableElement>();

		let syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: initialDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: null,
			tables: [summaryTable, projectTable, regionTable],
			visibleTables,
			resolvePosition: (tableEl) => {
				if (tableEl === summaryTable) {
					return initialDoc.line(3).from;
				}

				return tableEl === projectTable
					? initialDoc.line(7).from
					: initialDoc.line(11).from;
			},
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		const projectSelection = controller.createTableSelection(
			"Beautiful Table.md",
			1,
			7,
			2,
			projectTable,
		);
		const regionSelection = controller.createTableSelection(
			"Beautiful Table.md",
			2,
			11,
			2,
			regionTable,
		);

		await controller.updateTableStyle(projectSelection.stableId, {
			borderRadius: 11,
			columnWidths: ["150px", "210px"],
		});
		await controller.updateTableStyle(regionSelection.stableId, {
			borderRadius: 15,
			columnWidths: ["170px", "110px"],
			compact: false,
		});

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: updatedDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [insertedTable, movedSummaryTable, movedProjectTable, movedRegionTable],
			visibleTables,
			resolvePosition: (tableEl) => {
				if (tableEl === insertedTable) {
					return updatedDoc.line(3).from;
				}

				if (tableEl === movedSummaryTable) {
					return updatedDoc.line(7).from;
				}

				return tableEl === movedProjectTable
					? updatedDoc.line(11).from
					: updatedDoc.line(15).from;
			},
		});

		const movedProjectSelection = controller.createTableSelection(
			"Beautiful Table.md",
			2,
			11,
			2,
			movedProjectTable,
		);
		const movedRegionSelection = controller.createTableSelection(
			"Beautiful Table.md",
			3,
			15,
			2,
			movedRegionTable,
		);

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(movedProjectSelection.stableId).toBe(projectSelection.stableId);
		expect(movedRegionSelection.stableId).toBe(regionSelection.stableId);
		expect(movedProjectTable.style.width).toBe("360px");
		expect(movedProjectTable.style.getPropertyValue("--beautiful-table-radius")).toBe("11px");
		expect(movedRegionTable.style.width).toBe("280px");
		expect(movedRegionTable.style.getPropertyValue("--beautiful-table-radius")).toBe("15px");
		expect(movedRegionTable.classList.contains("is-beautiful-compact")).toBe(false);
		expect(insertedTable.style.width).toBe("");
		expect(movedSummaryTable.style.width).toBe("");
	});

	it("does not let a similar prepended table steal style when live preview widgets are recreated", async () => {
		const owner = createOwner();
		const {controller} = createController();
		await controller.loadSettings();

		const initialDoc = Text.of([
			"# A",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"Original tail note",
			"",
			"| owner | squad |",
			"| --- | --- |",
			"| ada | platform |",
		]);
		const updatedDoc = Text.of([
			"# A",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | todo |",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"Original tail note",
			"",
			"| owner | squad |",
			"| --- | --- |",
			"| ada | platform |",
		]);
		const originalTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const neighborTable = createTable(["owner", "squad"], [["ada", "platform"]]);
		const insertedTwinTable = createTable(["task", "status"], [["alpha", "todo"]]);
		const reboundOriginalTable = createTable(["task", "status"], [["alpha", "doing"]]);
		const reboundNeighborTable = createTable(["owner", "squad"], [["ada", "platform"]]);
		const visibleTables = new Set<HTMLTableElement>();

		let syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: initialDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: null,
			tables: [originalTable, neighborTable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === originalTable ? initialDoc.line(3).from : initialDoc.line(9).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		const originalSelection = controller.createTableSelection(
			"Beautiful Table.md",
			0,
			3,
			2,
			originalTable,
		);
		await controller.updateTableStyle(originalSelection.stableId, {
			borderRadius: 12,
			columnWidths: ["180px", "120px"],
			compact: false,
		});
		expect(originalTable.style.width).toBe("300px");

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: updatedDoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Beautiful Table.md",
			tables: [insertedTwinTable, reboundOriginalTable, reboundNeighborTable],
			visibleTables,
			resolvePosition: (tableEl) => {
				if (tableEl === insertedTwinTable) {
					return updatedDoc.line(3).from;
				}

				return tableEl === reboundOriginalTable
					? updatedDoc.line(7).from
					: updatedDoc.line(13).from;
			},
		});

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(controller.getBoundTableStableId(insertedTwinTable)).not.toBe(
			originalSelection.stableId,
		);
		expect(controller.getBoundTableStableId(reboundOriginalTable)).toBe(
			originalSelection.stableId,
		);
		expect(reboundOriginalTable.style.width).toBe("300px");
		expect(reboundOriginalTable.style.getPropertyValue("--beautiful-table-radius")).toBe(
			"12px",
		);
		expect(reboundOriginalTable.classList.contains("is-beautiful-compact")).toBe(false);
		expect(insertedTwinTable.style.width).toBe("");
		expect(insertedTwinTable.style.getPropertyValue("--beautiful-table-radius")).toBe(
			"8px",
		);
	});

	it("keeps a styled table rendered after switching to another table note and back", async () => {
		const owner = createOwner();
		const {controller} = createController();
		await controller.loadSettings();

		const noteADoc = Text.of([
			"# A",
			"",
			"| name | status |",
			"| --- | --- |",
			"| alpha | done |",
			"",
			"| team | owner |",
			"| --- | --- |",
			"| beta | ada |",
		]);
		const noteBDoc = Text.of([
			"# B",
			"",
			"| city | weather |",
			"| --- | --- |",
			"| shanghai | sunny |",
		]);
		const firstATable = createTable(["name", "status"], [["alpha", "done"]]);
		const secondATable = createTable(["team", "owner"], [["beta", "ada"]]);
		const noteBTable = createTable(["city", "weather"], [["shanghai", "sunny"]]);
		const reboundFirstATable = createTable(["name", "status"], [["alpha", "done"]]);
		const reboundSecondATable = createTable(["team", "owner"], [["beta", "ada"]]);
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
		expect(visibleTables).toEqual(new Set([firstATable, secondATable]));

		const firstSelection = controller.createTableSelection(
			"Beautiful Table.md",
			0,
			3,
			2,
			firstATable,
		);
		await controller.updateTableStyle(firstSelection.stableId, {
			compact: false,
			borderRadius: 12,
			columnWidths: ["140px", "220px"],
		});

		expect(firstATable.style.width).toBe("360px");
		expect(firstATable.style.getPropertyValue("--beautiful-table-radius")).toBe("12px");
		expect(firstATable.classList.contains("is-beautiful-compact")).toBe(false);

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
		expect(noteBTable.style.width).toBe("");
		expect(noteBTable.style.getPropertyValue("--beautiful-table-radius")).toBe("8px");

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: noteADoc,
			filePath: "Beautiful Table.md",
			previousFilePath: "Other Table.md",
			tables: [reboundFirstATable, reboundSecondATable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === reboundFirstATable
					? noteADoc.line(3).from
					: noteADoc.line(7).from,
		});

		expect(syncResult.deferredForFileSwitch).toBe(true);
		expect(visibleTables.size).toBe(0);

		syncResult = syncLivePreviewTables({
			owner,
			controller,
			doc: noteADoc,
			filePath: "Beautiful Table.md",
			previousFilePath: syncResult.nextFilePath,
			tables: [reboundFirstATable, reboundSecondATable],
			visibleTables,
			resolvePosition: (tableEl) =>
				tableEl === reboundFirstATable
					? noteADoc.line(3).from
					: noteADoc.line(7).from,
		});

		const reboundSelection = controller.createTableSelection(
			"Beautiful Table.md",
			0,
			3,
			2,
			reboundFirstATable,
		);

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(visibleTables).toEqual(new Set([reboundFirstATable, reboundSecondATable]));
		expect(reboundSelection.stableId).toBe(firstSelection.stableId);
		expect(reboundFirstATable.style.width).toBe("360px");
		expect(reboundFirstATable.style.getPropertyValue("--beautiful-table-radius")).toBe("12px");
		expect(reboundFirstATable.classList.contains("is-beautiful-compact")).toBe(false);
		expect(reboundSecondATable.style.width).toBe("");
	});

	it("reapplies styles to current tables even when a stale widget remains during the return switch", async () => {
		const owner = createOwner();
		const {controller} = createController();
		await controller.loadSettings();

		const noteADoc = Text.of([
			"# A",
			"",
			"| project | status |",
			"| --- | --- |",
			"| alpha | done |",
			"",
			"| owner | team |",
			"| --- | --- |",
			"| ada | platform |",
		]);
		const noteBDoc = Text.of([
			"# B",
			"",
			"| city | weather |",
			"| --- | --- |",
			"| beijing | windy |",
		]);
		const firstATable = createTable(["project", "status"], [["alpha", "done"]]);
		const secondATable = createTable(["owner", "team"], [["ada", "platform"]]);
		const noteBTable = createTable(["city", "weather"], [["beijing", "windy"]]);
		const staleATable = createTable(["stale", "widget"], [["old", "row"]]);
		const reboundFirstATable = createTable(["project", "status"], [["alpha", "done"]]);
		const reboundSecondATable = createTable(["owner", "team"], [["ada", "platform"]]);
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

		const secondSelection = controller.createTableSelection(
			"Beautiful Table.md",
			1,
			7,
			2,
			secondATable,
		);
		await controller.updateTableStyle(secondSelection.stableId, {
			borderRadius: 14,
			columnWidths: ["180px", "120px"],
		});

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

		const reboundSecondSelection = controller.createTableSelection(
			"Beautiful Table.md",
			1,
			7,
			2,
			reboundSecondATable,
		);

		expect(syncResult.deferredForFileSwitch).toBe(false);
		expect(syncResult.shouldRetry).toBe(false);
		expect(syncResult.seenTables).toEqual(
			new Set([reboundFirstATable, reboundSecondATable]),
		);
		expect(visibleTables).toEqual(
			new Set([reboundFirstATable, reboundSecondATable]),
		);
		expect(reboundSecondSelection.stableId).toBe(secondSelection.stableId);
		expect(reboundSecondATable.style.width).toBe("300px");
		expect(reboundSecondATable.style.getPropertyValue("--beautiful-table-radius")).toBe("14px");
		expect(staleATable.hasAttribute("data-beautiful-styled")).toBe(false);
		expect(reboundFirstATable.style.width).toBe("");
	});
});
