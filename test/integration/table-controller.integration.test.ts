// @vitest-environment jsdom

import {describe, expect, it, vi, beforeAll, beforeEach, afterEach} from "vitest";
import {MarkdownView, Notice, TFile, WorkspaceLeaf, type Component} from "obsidian";
import {BeautifulTableController} from "../../src/core/table-controller";
import BeautifulTablePlugin from "../../src/main";
import {
	buildLegacyTableKey,
	buildTableKey as buildPrimaryTableKey,
	DEFAULT_TABLE_STYLE,
	UNKNOWN_TABLE_LINE_START,
} from "../../src/styles/table-style";
import {BeautifulTableStyleView} from "../../src/ui/table-sidebar";
import {syncRenderedReadingModeTables} from "../../src/modes/reading-mode-utils";

function installObsidianDomHelpers(): void {
	const elementPrototype = Element.prototype as Element & {
		addClass?: (...classNames: string[]) => void;
		removeClass?: (...classNames: string[]) => void;
		toggleClass?: (className: string, force?: boolean) => void;
		empty?: () => void;
		createEl?: (tagName: string, options?: {cls?: string; text?: string}) => HTMLElement;
		createDiv?: (options?: {cls?: string; text?: string}) => HTMLDivElement;
		createSpan?: (options?: {cls?: string; text?: string}) => HTMLSpanElement;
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

	elementPrototype.createDiv ??= function (
		options?: {cls?: string; text?: string},
	): HTMLDivElement {
		return this.createEl?.("div", options) as HTMLDivElement;
	};

	elementPrototype.createSpan ??= function (
		options?: {cls?: string; text?: string},
	): HTMLSpanElement {
		return this.createEl?.("span", options) as HTMLSpanElement;
	};
}

function createOwner() {
	return {
		register: () => undefined,
		registerDomEvent: () => undefined,
	} as unknown as Component;
}

function createDomEventOwner() {
	const cleanupCallbacks: Array<() => void> = [];

	return {
		register: (callback: () => void) => {
			cleanupCallbacks.push(callback);
		},
		registerDomEvent: (
			element: HTMLElement,
			eventName: string,
			callback: EventListenerOrEventListenerObject,
			options?: AddEventListenerOptions,
		) => {
			element.addEventListener(eventName, callback, options);
			cleanupCallbacks.push(() =>
				element.removeEventListener(eventName, callback, options),
			);
		},
		unload: () => {
			for (const cleanup of cleanupCallbacks.splice(0)) {
				cleanup();
			}
		},
	} as unknown as Component;
}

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

function createController(styleKeys: string[]): {
	controller: BeautifulTableController;
	saveData: ReturnType<typeof vi.fn>;
} {
	const tableStyles = Object.fromEntries(
		styleKeys.map((key) => [key, DEFAULT_TABLE_STYLE]),
	);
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
				tableStyles,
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

function createTable(columnCount: number): HTMLTableElement {
	const table = document.createElement("table");
	const header = table.createTHead().insertRow();
	const body = table.createTBody().insertRow();

	for (let index = 0; index < columnCount; index += 1) {
		header.insertCell().textContent = `H${index + 1}`;
		body.insertCell().textContent = `R${index + 1}`;
	}

	return table;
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

function createTableFromRows(headers: string[], rows: string[][]): HTMLTableElement {
	const table = document.createElement("table");
	const header = table.createTHead().insertRow();

	for (const value of headers) {
		header.insertCell().textContent = value;
	}

	const body = table.createTBody();
	for (const rowValues of rows) {
		const row = body.insertRow();
		for (const value of rowValues) {
			row.insertCell().textContent = value;
		}
	}

	return table;
}

function setVisibleText(element: HTMLElement, text: string): void {
	Object.defineProperty(element, "innerText", {
		configurable: true,
		value: text,
	});
}

function createStaffTable(): HTMLTableElement {
	const table = document.createElement("table");
	const header = table.createTHead().insertRow();

	for (const value of ["Name", "Age", "Notes", "Join Date", "Department"]) {
		header.insertCell().textContent = value;
	}

	for (const rowValues of [
		["Michael", "32", "Senior engineer, team lead", "2022-08-20", "R&D"],
		["John", "18", "Intern, full-time offer pending", "2023-01-15", "Product"],
		["Robert", "30", "On parental leave until May", "2021-11-05", "Operations"],
		["David", "25", "Remote, based in Austin", "2024-03-10", "Design"],
	]) {
		const row = table.createTBody().insertRow();
		for (const value of rowValues) {
			row.insertCell().textContent = value;
		}
	}

	return table;
}

function createWidgetTable(columnCount: number): {
	widget: HTMLDivElement;
	table: HTMLTableElement;
} {
	const widget = document.createElement("div");
	widget.className = "cm-table-widget";
	const table = createTable(columnCount);
	widget.append(table);
	return {widget, table};
}

function waitForAnimationFrame(): Promise<void> {
	return new Promise((resolve) => {
		window.requestAnimationFrame(() => resolve());
	});
}

type BeautifulTableDebugEvent = {
	event: string;
	widthsAfter?: string[];
};

function parseBeautifulTableDebugEvents(
	consoleDebug: ReturnType<typeof vi.spyOn>,
): BeautifulTableDebugEvent[] {
	return consoleDebug.mock.calls
		.map(([message]) => {
			if (typeof message !== "string") {
				return null;
			}

			try {
				return JSON.parse(
					message.replace("[Beautiful Table Debug] ", ""),
				) as BeautifulTableDebugEvent;
			} catch {
				return null;
			}
		})
		.filter((entry): entry is BeautifulTableDebugEvent => entry !== null);
}

function expectDebugEventsInOrder(
	events: BeautifulTableDebugEvent[],
	expectedEvents: string[],
): void {
	let searchStart = 0;

	for (const expectedEvent of expectedEvents) {
		const matchIndex = events.findIndex(
			(entry, index) => index >= searchStart && entry.event === expectedEvent,
		);
		expect(matchIndex).toBeGreaterThanOrEqual(0);
		searchStart = matchIndex + 1;
	}
}

function createFile(path: string): TFile {
	const file = new TFile();
	file.path = path;
	return file;
}

function createMathControllerHost(
	options: {
		workspace?: Record<string, unknown>;
		vault?: Record<string, unknown>;
		metadataCache?: Record<string, unknown>;
		settings?: Record<string, unknown>;
	} = {},
) {
	return {
		app: {
			workspace: {
				getLeavesOfType: () => [],
				revealLeaf: async () => undefined,
				getRightLeaf: () => null,
				getActiveViewOfType: () => null,
				...options.workspace,
			},
			vault: {
				getAbstractFileByPath: () => null,
				read: async () => "",
				modify: async () => undefined,
				...options.vault,
			},
			metadataCache: {
				getFileCache: () => null,
				...options.metadataCache,
			},
		},
		loadData: async () => ({
			language: "zh",
			defaultStyle: DEFAULT_TABLE_STYLE,
			tableStyles: {},
			tableStylesById: {},
			tableIdentityRecords: [],
			...options.settings,
		}),
		saveData: vi.fn(async () => undefined),
	};
}

type SidebarWidthInputHarness = {
	plugin: BeautifulTablePlugin;
	sidebarLeaf: WorkspaceLeaf;
	sidebarView: BeautifulTableStyleView;
	selection: ReturnType<BeautifulTableController["createTableSelection"]>;
	inputs: HTMLInputElement[];
	workspaceListeners: Map<string, (payload?: unknown) => void>;
};

async function createSidebarWidthInputHarness(
	options: {
		columnCount?: number;
		initialWidths?: string[];
	} = {},
): Promise<SidebarWidthInputHarness> {
	const workspaceListeners = new Map<string, (payload?: unknown) => void>();
	const activeView = new MarkdownView();
	vi.spyOn(activeView, "getMode").mockReturnValue("source");
	const file = createFile("Beautiful Table.md");
	activeView.file = file;
	const sidebarLeaf = new WorkspaceLeaf();
	const app = {
		workspace: {
			on: vi.fn((eventName: string, callback: (payload?: unknown) => void) => {
				workspaceListeners.set(eventName, callback);
				return () => undefined;
			}),
			getActiveViewOfType: () => activeView,
			getLeavesOfType: () => [sidebarLeaf],
			getRightLeaf: () => null,
			revealLeaf: vi.fn(async () => undefined),
		},
		vault: {
			getAbstractFileByPath: () => null,
			read: async () => "",
			modify: async () => undefined,
		},
		metadataCache: {
			getFileCache: () => null,
		},
	};
	const plugin = new BeautifulTablePlugin(app as never);
	const sidebarView = new BeautifulTableStyleView(sidebarLeaf, plugin.controller);
	sidebarLeaf.view = sidebarView;
	document.body.append(sidebarView.contentEl);
	(plugin as unknown as {loadData: () => Promise<unknown>}).loadData = async () => ({
		language: "zh",
		defaultStyle: DEFAULT_TABLE_STYLE,
		tableStyles: {},
		tableStylesById: {},
		tableIdentityRecords: [],
	});
	(plugin as unknown as {saveData: () => Promise<void>}).saveData = async () => undefined;
	(plugin as unknown as {registerView: () => void}).registerView = () => undefined;
	(plugin as unknown as {registerEditorExtension: () => void}).registerEditorExtension =
		() => undefined;

	await plugin.onload();

	const table = createTable(options.columnCount ?? 2);
	document.body.append(table);
	const selection = plugin.controller.createTableSelection(
		file.path,
		0,
		4,
		options.columnCount ?? 2,
		table,
	);
	plugin.controller.bindTableElement(createDomEventOwner(), table, {
		...selection,
		element: table,
		mode: "live-preview",
	});
	await plugin.controller.selectTable(selection, {focusSidebar: false});

	for (const [columnIndex, width] of (options.initialWidths ?? []).entries()) {
		await plugin.controller.updateColumnWidth(selection.stableId, columnIndex, width);
	}

	const inputs = Array.from(
		sidebarView.contentEl.querySelectorAll<HTMLInputElement>(
			".beautiful-table-sidebar-column-setting input",
		),
	);
	expect(inputs).toHaveLength(options.columnCount ?? 2);

	return {
		plugin,
		sidebarLeaf,
		sidebarView,
		selection,
		inputs,
		workspaceListeners,
	};
}

function createMathControllerWithSourceEditor(
	filePath: string,
	initialSource: string,
): {
	controller: BeautifulTableController;
	file: TFile;
	replaceRange: ReturnType<typeof vi.fn>;
	getSource: () => string;
} {
	const file = createFile(filePath);
	let source = initialSource;
	const replaceRange = vi.fn(
		(
			replacement: string,
			from: {line: number; ch: number},
			to: {line: number; ch: number},
		) => {
			const lines = source.split("\n");
			lines.splice(
				from.line,
				to.line - from.line + 1,
				...replacement.split("\n"),
			);
			source = lines.join("\n");
		},
	);
	const markdownView = new MarkdownView() as MarkdownView & {
		editor: {
			getValue: () => string;
			getLine: (line: number) => string;
			replaceRange: typeof replaceRange;
		};
	};
	markdownView.file = file;
	markdownView.editor = {
		getValue: () => source,
		getLine: (line: number) => source.split("\n")[line] ?? "",
		replaceRange,
	};
	vi.spyOn(markdownView, "getMode").mockReturnValue("source");

	return {
		controller: new BeautifulTableController(
			createMathControllerHost({
				workspace: {
					getLeavesOfType: () => [{view: markdownView}],
					getActiveViewOfType: () => markdownView,
				},
				vault: {
					getAbstractFileByPath: () => file,
					read: async () => source,
				},
			}) as never,
		),
		file,
		replaceRange,
		getSource: () => source,
	};
}

function createColumnMoveControllerWithSourceEditor(
	filePath: string,
	initialSource: string,
): {
	controller: BeautifulTableController;
	file: TFile;
	focus: ReturnType<typeof vi.fn>;
	replaceRange: ReturnType<typeof vi.fn>;
	setCursor: ReturnType<typeof vi.fn>;
	setSource: (nextSource: string) => void;
	transaction: ReturnType<typeof vi.fn>;
	getSource: () => string;
} {
	const file = createFile(filePath);
	let source = initialSource;
	const replaceSourceRange = (
		replacement: string,
		from: {line: number; ch: number},
		to: {line: number; ch: number} = from,
	): void => {
		const lines = source.split("\n");
		lines.splice(
			from.line,
			to.line - from.line + 1,
			...replacement.split("\n"),
		);
		source = lines.join("\n");
	};
	const focus = vi.fn();
	const replaceRange = vi.fn(replaceSourceRange);
	const setCursor = vi.fn();
	const transaction = vi.fn(
		(
			tx: {
				changes?: Array<{
					from: {line: number; ch: number};
					to?: {line: number; ch: number};
					text: string;
				}>;
			},
		) => {
			for (const change of [...(tx.changes ?? [])].reverse()) {
				replaceSourceRange(change.text, change.from, change.to);
			}
		},
	);
	const markdownView = new MarkdownView() as MarkdownView & {
		editor: {
			focus: typeof focus;
			getLine: (line: number) => string;
			getValue: () => string;
			lastLine: () => number;
			replaceRange: typeof replaceRange;
			setCursor: ReturnType<typeof vi.fn>;
			transaction: typeof transaction;
		};
	};
	markdownView.file = file;
	markdownView.editor = {
		focus,
		getLine: (line: number) => source.split("\n")[line] ?? "",
		getValue: () => source,
		lastLine: () => source.split("\n").length - 1,
		replaceRange,
		setCursor,
		transaction,
	};
	vi.spyOn(markdownView, "getMode").mockReturnValue("source");

	return {
		controller: new BeautifulTableController(
			createMathControllerHost({
				workspace: {
					getLeavesOfType: () => [{view: markdownView}],
					getActiveViewOfType: () => markdownView,
				},
				vault: {
					getAbstractFileByPath: () => file,
					read: async () => source,
				},
			}) as never,
		),
		file,
		focus,
		replaceRange,
		setCursor,
		setSource: (nextSource: string) => {
			source = nextSource;
		},
		transaction,
		getSource: () => source,
	};
}

function createMathControllerWithVaultFile(
	filePath: string,
	source: string,
): {
	controller: BeautifulTableController;
	file: TFile;
	modify: ReturnType<typeof vi.fn>;
} {
	const file = createFile(filePath);
	const modify = vi.fn(async () => undefined);

	return {
		controller: new BeautifulTableController(
			createMathControllerHost({
				vault: {
					getAbstractFileByPath: () => file,
					read: async () => source,
					modify,
				},
			}) as never,
		),
		file,
		modify,
	};
}

beforeAll(() => {
	installObsidianDomHelpers();
});

beforeEach(() => {
	document.body.innerHTML = "";
	Notice.notices = [];
	vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
		callback(0);
		return 1;
	});
	vi.stubGlobal("cancelAnimationFrame", () => undefined);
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

describe("table controller integration", () => {
	describe("stable identity behavior", () => {
		it("falls back to the runtime key before a DOM table can be fingerprinted", async () => {
			const {controller} = createController([]);
			await controller.loadSettings();

			const selection = controller.createTableSelection(
				"Beautiful Table.md",
				0,
				4,
				2,
			);

			expect(selection.stableId).toBe(selection.key);
			expect(controller.settings.tableIdentityRecords).toHaveLength(0);
		});

		it("stores initialized widths under the resolved stable id", async () => {
			const {controller, saveData} = createController([]);
			await controller.loadSettings();

			const table = createTable(2);
			document.body.append(table);
			const selection = controller.createTableSelection(
				"Beautiful Table.md",
				0,
				4,
				2,
				table,
			);

			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			await controller.selectTable(selection, {focusSidebar: false});

			expect(selection.stableId).not.toBe(selection.key);
			expect(controller.settings.tableStylesById[selection.stableId]).toBeDefined();
			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths.length,
			).toBe(2);
			expect(controller.settings.tableStyles[selection.key]).toBeUndefined();
			expect(saveData).toHaveBeenCalledTimes(1);
		});

		it("keeps reading mode tables display-only when clicked", async () => {
			const revealLeaf = vi.fn(async () => undefined);
			const setViewState = vi.fn(async () => undefined);
			const {controller} = createController([]);
			const workspace = (controller as unknown as {
				app: {
					workspace: {
						getLeavesOfType: () => never[];
						getRightLeaf: () => {setViewState: typeof setViewState};
						revealLeaf: typeof revealLeaf;
					};
				};
			}).app.workspace;
			workspace.getLeavesOfType = () => [];
			workspace.getRightLeaf = () => ({setViewState});
			workspace.revealLeaf = revealLeaf;
			await controller.loadSettings();

			const table = createTable(2);
			document.body.append(table);
			const selection = controller.createTableSelection(
				"Beautiful Table.md",
				0,
				4,
				2,
				table,
			);

			controller.bindTableElement(createDomEventOwner(), table, {
				...selection,
				element: table,
				mode: "reading",
			});
			table.dispatchEvent(new MouseEvent("click", {bubbles: true, button: 0}));

			expect(table.dataset.beautifulStyled).toBe("true");
			expect(controller.getSelectedTable()).toBeNull();
			expect(setViewState).not.toHaveBeenCalled();
			expect(revealLeaf).not.toHaveBeenCalled();
		});

		it("does not open the editable sidebar command from reading mode", async () => {
			const revealLeaf = vi.fn(async () => undefined);
			const setViewState = vi.fn(async () => undefined);
			const activeView = new MarkdownView();
			vi.spyOn(activeView, "getMode").mockReturnValue("preview");
			const controller = new BeautifulTableController(
				createMathControllerHost({
					workspace: {
						getActiveViewOfType: () => activeView,
						getLeavesOfType: () => [],
						getRightLeaf: () => ({setViewState}),
						revealLeaf,
					},
				}) as never,
			);
			await controller.loadSettings();

			await controller.openEditableTableStyleSidebar();

			expect(setViewState).not.toHaveBeenCalled();
			expect(revealLeaf).not.toHaveBeenCalled();
			expect(Notice.notices).toEqual([
				"切换到实时预览后再编辑表格样式。",
			]);
		});

		it("opens the editable sidebar command from live preview", async () => {
			const revealLeaf = vi.fn(async () => undefined);
			const setViewState = vi.fn(async () => undefined);
			const activeView = new MarkdownView();
			vi.spyOn(activeView, "getMode").mockReturnValue("source");
			const controller = new BeautifulTableController(
				createMathControllerHost({
					workspace: {
						getActiveViewOfType: () => activeView,
						getLeavesOfType: () => [],
						getRightLeaf: () => ({setViewState}),
						revealLeaf,
					},
				}) as never,
			);
			await controller.loadSettings();

			await controller.openEditableTableStyleSidebar();

			expect(setViewState).toHaveBeenCalledTimes(1);
			expect(revealLeaf).toHaveBeenCalledTimes(1);
			expect(Notice.notices).toEqual([]);
		});

		it("keeps focused column width inputs mounted when the sidebar leaf becomes active", async () => {
			const {sidebarLeaf, inputs, workspaceListeners} =
				await createSidebarWidthInputHarness();
			const input = inputs[0];
			input.focus();

			workspaceListeners.get("active-leaf-change")?.(sidebarLeaf);

			expect(input.isConnected).toBe(true);
			expect(document.activeElement).toBe(input);
		});

		it("marks only simple toggle settings as compact inline sidebar rows", async () => {
			const {sidebarView} = await createSidebarWidthInputHarness();

			const inlineSettings = Array.from(
				sidebarView.contentEl.querySelectorAll<HTMLElement>(
					".beautiful-table-sidebar-table-style-toggle",
				),
			);
			const columnSettings = Array.from(
				sidebarView.contentEl.querySelectorAll<HTMLElement>(
					".beautiful-table-sidebar-column-setting",
				),
			);

			expect(inlineSettings).toHaveLength(4);
			expect(
				inlineSettings.map((setting) =>
					setting.querySelector(".setting-item-name")?.textContent,
				),
			).toEqual([
				"第一行作为标题行",
				"第一列作为标题列",
				"斑马纹行",
				"紧凑间距",
			]);
			expect(
				columnSettings.some((setting) =>
					setting.classList.contains("beautiful-table-sidebar-table-style-toggle"),
				),
			).toBe(false);
		});

		it("defers column width input commits until the field loses focus", async () => {
			const {plugin, selection, inputs} = await createSidebarWidthInputHarness({
				initialWidths: ["100"],
			});
			const updateColumnWidth = vi.spyOn(plugin.controller, "updateColumnWidth");
			const input = inputs[0];
			expect(input.value).toBe("100");

			input.focus();
			input.value = "10";
			input.dispatchEvent(new Event("input", {bubbles: true}));
			await Promise.resolve();

			expect(updateColumnWidth).not.toHaveBeenCalled();
			expect(
				plugin.controller.getResolvedStyle(selection.stableId).columnWidths[0],
			).toBe("100px");
			expect(input.isConnected).toBe(true);

			input.value = "80";
			input.dispatchEvent(new Event("input", {bubbles: true}));
			input.blur();
			await Promise.resolve();

			expect(updateColumnWidth).toHaveBeenCalledTimes(1);
			expect(updateColumnWidth).toHaveBeenCalledWith(
				selection.stableId,
				0,
				"80",
			);
			expect(
				plugin.controller.getResolvedStyle(selection.stableId).columnWidths[0],
			).toBe("80px");
		});

		it("commits column width immediately when stepping with arrow keys", async () => {
			const {plugin, selection, inputs} = await createSidebarWidthInputHarness({
				initialWidths: ["100"],
			});
			const updateColumnWidth = vi.spyOn(plugin.controller, "updateColumnWidth");
			const input = inputs[0];
			expect(input.value).toBe("100");

			input.focus();
			input.value = "110";
			input.dispatchEvent(new KeyboardEvent("keyup", {
				bubbles: true,
				key: "ArrowUp",
			}));
			await Promise.resolve();

			expect(updateColumnWidth).toHaveBeenCalledTimes(1);
			expect(updateColumnWidth).toHaveBeenCalledWith(
				selection.stableId,
				0,
				"110",
			);
			expect(
				plugin.controller.getResolvedStyle(selection.stableId).columnWidths[0],
			).toBe("110px");
			expect(input.isConnected).toBe(true);
			expect(document.activeElement).toBe(input);
		});

		it("restores the last committed column width when pressing Escape", async () => {
			const {plugin, selection, inputs} = await createSidebarWidthInputHarness({
				initialWidths: ["100"],
			});
			const updateColumnWidth = vi.spyOn(plugin.controller, "updateColumnWidth");
			const input = inputs[0];

			input.focus();
			input.value = "80";
			input.dispatchEvent(new Event("input", {bubbles: true}));
			input.dispatchEvent(new KeyboardEvent("keydown", {
				bubbles: true,
				key: "Escape",
			}));
			await Promise.resolve();

			expect(updateColumnWidth).not.toHaveBeenCalled();
			expect(input.value).toBe("100");
			expect(
				plugin.controller.getResolvedStyle(selection.stableId).columnWidths[0],
			).toBe("100px");
		});

		it("commits column width once when pressing Enter", async () => {
			const {plugin, selection, inputs} = await createSidebarWidthInputHarness({
				initialWidths: ["100"],
			});
			const updateColumnWidth = vi.spyOn(plugin.controller, "updateColumnWidth");
			const input = inputs[0];

			input.focus();
			input.value = "80";
			input.dispatchEvent(new Event("input", {bubbles: true}));
			input.dispatchEvent(new KeyboardEvent("keydown", {
				bubbles: true,
				key: "Enter",
			}));
			await Promise.resolve();

			expect(updateColumnWidth).toHaveBeenCalledTimes(1);
			expect(updateColumnWidth).toHaveBeenCalledWith(
				selection.stableId,
				0,
				"80",
			);
			expect(
				plugin.controller.getResolvedStyle(selection.stableId).columnWidths[0],
			).toBe("80px");
		});

		it("keeps uncommitted edits isolated between column width inputs", async () => {
			const {plugin, selection, inputs} = await createSidebarWidthInputHarness({
				columnCount: 3,
				initialWidths: ["100", "200", "300"],
			});
			const updateColumnWidth = vi.spyOn(plugin.controller, "updateColumnWidth");
			const firstInput = inputs[0];
			const secondInput = inputs[1];

			firstInput.focus();
			firstInput.value = "80";
			firstInput.dispatchEvent(new Event("input", {bubbles: true}));
			firstInput.dispatchEvent(new KeyboardEvent("keydown", {
				bubbles: true,
				key: "Escape",
			}));
			await Promise.resolve();

			expect(updateColumnWidth).not.toHaveBeenCalled();
			expect(firstInput.value).toBe("100");
			expect(
				plugin.controller.getResolvedStyle(selection.stableId).columnWidths,
			).toEqual(["100px", "200px", "300px"]);

			secondInput.focus();
			secondInput.value = "220";
			secondInput.dispatchEvent(new KeyboardEvent("keyup", {
				bubbles: true,
				key: "ArrowUp",
			}));
			await Promise.resolve();

			expect(updateColumnWidth).toHaveBeenCalledTimes(1);
			expect(updateColumnWidth).toHaveBeenCalledWith(
				selection.stableId,
				1,
				"220",
			);
			expect(
				plugin.controller.getResolvedStyle(selection.stableId).columnWidths,
			).toEqual(["100px", "220px", "300px"]);
			expect(firstInput.value).toBe("100");
		});

		it("renders stale reading mode sidebar selections as read-only", async () => {
			const {controller} = createController([]);
			await controller.loadSettings();

			const table = createTable(2);
			document.body.append(table);
			const selection = controller.createTableSelection(
				"Beautiful Table.md",
				0,
				4,
				2,
				table,
			);

			controller.bindTableElement(createDomEventOwner(), table, {
				...selection,
				element: table,
				mode: "reading",
			});
			await controller.selectTable(selection, {focusSidebar: false});

			const view = new BeautifulTableStyleView(new WorkspaceLeaf(), controller);
			view.render();

			expect(view.contentEl.textContent).toContain(
				"切换到实时预览后再编辑表格样式。",
			);
			expect(
				view.contentEl.querySelector(".beautiful-table-sidebar-column-setting"),
			).toBeNull();
			expect(view.contentEl.querySelector("input")).toBeNull();
			expect(view.contentEl.querySelector("button")).toBeNull();
		});

		it("renders stale live preview selections as read-only after switching to reading mode", async () => {
			const activeView = new MarkdownView();
			const getMode = vi.spyOn(activeView, "getMode").mockReturnValue("source");
			const controller = new BeautifulTableController(
				createMathControllerHost({
					workspace: {
						getActiveViewOfType: () => activeView,
					},
				}) as never,
			);
			await controller.loadSettings();

			const table = createTable(2);
			document.body.append(table);
			const selection = controller.createTableSelection(
				"Beautiful Table.md",
				0,
				4,
				2,
				table,
			);

			controller.bindTableElement(createDomEventOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});

			getMode.mockReturnValue("preview");
			const view = new BeautifulTableStyleView(new WorkspaceLeaf(), controller);
			view.render();

			expect(view.contentEl.textContent).toContain(
				"切换到实时预览后再编辑表格样式。",
			);
			expect(view.contentEl.querySelector("input")).toBeNull();
			expect(view.contentEl.querySelector("button")).toBeNull();
		});

		it("ignores stale sidebar edits after switching to reading mode", async () => {
			const activeView = new MarkdownView();
			const getMode = vi.spyOn(activeView, "getMode").mockReturnValue("source");
			const {controller, saveData} = createController([]);
			const workspace = (controller as unknown as {
				app: {
					workspace: {
						getActiveViewOfType: () => MarkdownView | null;
					};
				};
			}).app.workspace;
			workspace.getActiveViewOfType = () => activeView;
			await controller.loadSettings();

			const table = createTable(2);
			document.body.append(table);
			const selection = controller.createTableSelection(
				"Beautiful Table.md",
				0,
				4,
				2,
				table,
			);

			controller.bindTableElement(createDomEventOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			saveData.mockClear();

			getMode.mockReturnValue("preview");
			controller.noteActiveMarkdownView(activeView);
			workspace.getActiveViewOfType = () => null;
			await controller.updateColumnWidth(selection.stableId, 0, "320");

			expect(controller.getResolvedStyle(selection.stableId).columnWidths[0]).not.toBe(
				"320px",
			);
			expect(saveData).not.toHaveBeenCalled();
		});
	});

	describe("auto width refresh", () => {
		it("refreshes auto widths after formula rendering expands an initially empty column", async () => {
			const {controller} = createController([]);
			await controller.loadSettings();

			const wrapper = document.createElement("div");
			Object.defineProperty(wrapper, "clientWidth", {value: 720, configurable: true});
			const table = createTable(2);
			const formulaCell = table.tBodies[0]?.rows[0]?.cells[0];
			const noteCell = table.tBodies[0]?.rows[0]?.cells[1];
			formulaCell!.textContent = "";
			noteCell!.textContent = "ok";
			wrapper.append(table);
			document.body.append(wrapper);

			const selection = controller.createTableSelection(
				"Beautiful Table.md",
				0,
				4,
				2,
				table,
			);

			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			await controller.selectTable(selection, {focusSidebar: false});

			const initialWidth = Number.parseInt(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths[0] ?? "0",
				10,
			);
			expect(initialWidth).toBeLessThan(140);

			const mathWrapper = document.createElement("span");
			mathWrapper.className = "math math-block";
			const mathRender = document.createElement("mjx-container");
			const mathInner = document.createElement("mjx-mtable");
			mathInner.style.minWidth = "12em";
			mathRender.append(mathInner);
			mathWrapper.append(mathRender);
			formulaCell?.append(mathWrapper);

			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			const refreshedWidth = Number.parseInt(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths[0] ?? "0",
				10,
			);
			expect(refreshedWidth).toBeGreaterThan(initialWidth);
			expect(refreshedWidth).toBeGreaterThan(160);
		});

		it("does not override manual widths when formula rendering changes measured width", async () => {
			const {controller} = createController([]);
			await controller.loadSettings();

			const wrapper = document.createElement("div");
			Object.defineProperty(wrapper, "clientWidth", {value: 720, configurable: true});
			const table = createTable(2);
			const formulaCell = table.tBodies[0]?.rows[0]?.cells[0];
			formulaCell!.textContent = "";
			wrapper.append(table);
			document.body.append(wrapper);

			const selection = controller.createTableSelection(
				"Beautiful Table.md",
				0,
				4,
				2,
				table,
			);

			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			await controller.updateColumnWidth(selection.stableId, 0, "240");

			const mathWrapper = document.createElement("span");
			mathWrapper.className = "math math-block";
			const mathRender = document.createElement("mjx-container");
			const mathInner = document.createElement("mjx-mtable");
			mathInner.style.minWidth = "12em";
			mathRender.append(mathInner);
			mathWrapper.append(mathRender);
			formulaCell?.append(mathWrapper);

			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths[0],
			).toBe("240px");
		});

		it("does not refresh auto widths from transient live-preview handle classes", async () => {
			const {controller} = createController([]);
			await controller.loadSettings();

			const table = createTable(2);
			table.tHead!.rows[0]!.cells[0]!.textContent =
				"Long header content for first column";
			table.tHead!.rows[0]!.cells[1]!.textContent =
				"Long header content for second column";
			table.tBodies[0]!.rows[0]!.cells[0]!.textContent = "";
			table.tBodies[0]!.rows[0]!.cells[1]!.textContent = "";
			document.body.append(table);
			table.getBoundingClientRect = () =>
				({
					width: table.querySelector(".mod-active-col-handle") ? 128 : 220,
					height: 32,
					top: 0,
					left: 0,
					right: table.querySelector(".mod-active-col-handle") ? 128 : 220,
					bottom: 32,
					x: 0,
					y: 0,
					toJSON: () => ({}),
				}) as DOMRect;

			const selection = controller.createTableSelection(
				"Beautiful Table.md",
				0,
				4,
				2,
				table,
			);

			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			const initialWidths = [
				...(controller.settings.tableStylesById[selection.stableId]?.columnWidths ?? []),
			];

			table.tHead!.rows[0]!.cells[1]!.classList.add(
				"mod-active-col-handle",
				"is-selected",
				"top",
			);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths,
			).toEqual(initialWidths);
			expect(
				table.tHead!.rows[0]!.cells[1]!.classList.contains("mod-active-col-handle"),
			).toBe(true);
		});

		it.each([
			{name: "header A1 cell", row: "head", columnIndex: 0, editorText: "A1"},
			{name: "header B1 cell", row: "head", columnIndex: 1, editorText: "B1"},
			{name: "empty cell below A1", row: "body", columnIndex: 0, editorText: ""},
			{name: "empty cell below B1", row: "body", columnIndex: 1, editorText: ""},
		] as const)("does not refresh auto widths from active live-preview editor in $name", async ({
			columnIndex,
			editorText,
			row,
		}) => {
			const {controller} = createController([]);
			await controller.loadSettings();

			const table = createTable(2);
			table.tHead!.rows[0]!.cells[0]!.textContent = "A1";
			table.tHead!.rows[0]!.cells[1]!.textContent = "B1";
			table.tBodies[0]!.rows[0]!.cells[0]!.textContent = "";
			table.tBodies[0]!.rows[0]!.cells[1]!.textContent = "";
			document.body.append(table);

			const selection = controller.createTableSelection(
				"Beautiful Table.md",
				0,
				4,
				2,
				table,
			);

			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			const initialWidths = [
				...(controller.settings.tableStylesById[selection.stableId]?.columnWidths ?? []),
			];
			const activeEditorLine = document.createElement("div");
			activeEditorLine.className = "cm-active cm-line";
			activeEditorLine.textContent = editorText;
			const targetCell = row === "head"
				? table.tHead!.rows[0]!.cells[columnIndex]
				: table.tBodies[0]!.rows[0]!.cells[columnIndex];
			targetCell!.append(activeEditorLine);

			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths,
			).toEqual(initialWidths);
			expect(activeEditorLine.isConnected).toBe(true);
		});

		it("does not shrink Staff table auto widths during transient row reorder measurement", async () => {
			const {controller} = createController([]);
			await controller.loadSettings();

			const wrapper = document.createElement("div");
			Object.defineProperty(wrapper, "clientWidth", {value: 760, configurable: true});
			const table = createStaffTable();
			wrapper.append(table);
			document.body.append(wrapper);

			const selection = controller.createTableSelection(
				"Staff.md",
				0,
				3,
				5,
				table,
			);

			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			const initialWidths = [
				...(controller.settings.tableStylesById[selection.stableId]?.columnWidths ?? []),
			];
			const initialNotesWidth = Number.parseInt(initialWidths[2] ?? "0", 10);
			expect(initialNotesWidth).toBeGreaterThan(120);

			for (const row of Array.from(table.tBodies).flatMap((body) => Array.from(body.rows))) {
				if (row.cells[2]) {
					row.cells[2]!.textContent = "x";
				}
			}

			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			expect(controller.settings.tableStylesById[selection.stableId]?.columnWidths).toEqual(
				initialWidths,
			);
		});

		it("does not expand responsive image columns from live-preview image link editing", async () => {
			const {controller} = createController([]);
			await controller.loadSettings();

			const wrapper = document.createElement("div");
			Object.defineProperty(wrapper, "clientWidth", {value: 640, configurable: true});
			const table = document.createElement("table");
			const headerRow = table.createTHead().insertRow();
			headerRow.insertCell().textContent = "A1";
			headerRow.insertCell().textContent = "B1";
			headerRow.insertCell().textContent = "";
			const bodyRow = table.createTBody().insertRow();
			bodyRow.insertCell().textContent = "";
			const imageCell = bodyRow.insertCell();
			bodyRow.insertCell().textContent = "";
			const image = document.createElement("img");
			image.src = "https://pic0.sucaisucai.com/11/50/11050520_2.jpg";
			image.getBoundingClientRect = () =>
				({
					width: Math.max(0, imageCell.getBoundingClientRect().width - 32),
					height: 240,
					top: 0,
					left: 0,
					right: Math.max(0, imageCell.getBoundingClientRect().width - 32),
					bottom: 240,
					x: 0,
					y: 0,
					toJSON: () => ({}),
				}) as DOMRect;
			imageCell.append(image);
			wrapper.append(table);
			document.body.append(wrapper);

			let imageColumnWidth = 160;
			imageCell.getBoundingClientRect = () =>
				({
					width: imageColumnWidth,
					height: 240,
					top: 0,
					left: 0,
					right: imageColumnWidth,
					bottom: 240,
					x: 0,
					y: 0,
					toJSON: () => ({}),
				}) as DOMRect;

			const selection = controller.createTableSelection(
				"Beautiful Table.md",
				0,
				4,
				3,
				table,
			);

			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});

			const initialWidths = [
				...(controller.settings.tableStylesById[selection.stableId]?.columnWidths ?? []),
			];
			imageColumnWidth = Number.parseInt(initialWidths[1] ?? "160", 10);

			const activeEditorLine = document.createElement("div");
			activeEditorLine.className = "cm-active cm-line";
			activeEditorLine.textContent =
				"![描述](https://pic0.sucaisucai.com/11/50/11050520_2.jpg)";
			imageCell.append(activeEditorLine);

			for (let index = 0; index < 4; index += 1) {
				controller.bindTableElement(createOwner(), table, {
					...selection,
					element: table,
					mode: "live-preview",
				});
				imageColumnWidth += 80;
			}

			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths,
			).toEqual(initialWidths);
			expect(activeEditorLine.isConnected).toBe(true);
		});
	});

	describe("selection handoff", () => {
		it("highlights only the selected live preview element when another view binds the same table", async () => {
			const key = buildPrimaryTableKey("Beautiful Table.md", 4, 0);
			const {controller} = createController([key]);
			await controller.loadSettings();

			const firstWrapper = document.createElement("div");
			const secondWrapper = document.createElement("div");
			const firstTable = createTable(2);
			const secondTable = createTable(2);
			firstWrapper.append(firstTable);
			secondWrapper.append(secondTable);
			document.body.append(firstWrapper, secondWrapper);

			const binding = {
				stableId: key,
				key,
				filePath: "Beautiful Table.md",
				tableIndex: 0,
				lineStart: 4,
				columnCount: 2,
				mode: "live-preview" as const,
			};

			controller.bindTableElement(createOwner(), firstTable, {
				...binding,
				element: firstTable,
			});
			controller.bindTableElement(createOwner(), secondTable, {
				...binding,
				element: secondTable,
			});

			await controller.selectTable(
				{
					...binding,
				},
				{focusSidebar: false},
			);

			expect(firstTable.classList.contains("is-beautiful-table-active")).toBe(true);
			expect(secondTable.classList.contains("is-beautiful-table-active")).toBe(false);

			controller.unbindTableElement(firstTable);

			expect(controller.getSelectedTable()).toMatchObject({
				key,
				filePath: "Beautiful Table.md",
				tableIndex: 0,
				lineStart: 4,
			});
			expect(
				(controller as unknown as {
					selectionState: {getSelectedTableElement(): HTMLTableElement | null};
				}).selectionState.getSelectedTableElement(),
			).toBe(secondTable);
			expect(firstTable.classList.contains("is-beautiful-table-active")).toBe(false);
			expect(secondTable.classList.contains("is-beautiful-table-active")).toBe(true);
		});

		it("does not highlight reading mode tables that share the selected live preview stable id", async () => {
			const key = buildPrimaryTableKey("Beautiful Table.md", 4, 0);
			const {controller} = createController([key]);
			await controller.loadSettings();

			const livePreviewTable = createTable(2);
			const readingTable = createTable(2);
			document.body.append(livePreviewTable, readingTable);

			const selection = {
				stableId: key,
				key,
				filePath: "Beautiful Table.md",
				tableIndex: 0,
				lineStart: 4,
				columnCount: 2,
			};

			controller.bindTableElement(createOwner(), livePreviewTable, {
				...selection,
				element: livePreviewTable,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});

			controller.bindTableElement(createOwner(), readingTable, {
				...selection,
				element: readingTable,
				mode: "reading",
			});
			controller.refreshAllTables();

			expect(livePreviewTable.classList.contains("is-beautiful-table-active")).toBe(true);
			expect(readingTable.classList.contains("is-beautiful-table-active")).toBe(false);
		});

		it("keeps reading mode styles synced when editing the selected live preview table", async () => {
			const key = buildPrimaryTableKey("Beautiful Table.md", 4, 0);
			const {controller} = createController([key]);
			await controller.loadSettings();

			const livePreviewTable = createTable(2);
			const readingTable = createTable(2);
			document.body.append(livePreviewTable, readingTable);

			const selection = {
				stableId: key,
				key,
				filePath: "Beautiful Table.md",
				tableIndex: 0,
				lineStart: 4,
				columnCount: 2,
			};

			controller.bindTableElement(createOwner(), livePreviewTable, {
				...selection,
				element: livePreviewTable,
				mode: "live-preview",
			});
			controller.bindTableElement(createOwner(), readingTable, {
				...selection,
				element: readingTable,
				mode: "reading",
			});
			await controller.selectTable(selection, {focusSidebar: false});

			await controller.updateColumnWidth(selection.stableId, 0, "320");

			expect(controller.getResolvedStyle(selection.stableId).columnWidths[0]).toBe(
				"320px",
			);
			expect(
				livePreviewTable.querySelector("col")?.style.width,
			).toBe("320px");
			expect(
				readingTable.querySelector("col")?.style.width,
			).toBe("320px");
			expect(readingTable.classList.contains("is-beautiful-table-active")).toBe(false);
		});

		it("allows a newly selected live preview table to update reading mode after leaving preview mode", async () => {
			const activeView = new MarkdownView();
			vi.spyOn(activeView, "getMode").mockReturnValue("preview");
			const key = buildPrimaryTableKey("Beautiful Table.md", 4, 0);
			const {controller, saveData} = createController([key]);
			const workspace = (controller as unknown as {
				app: {
					workspace: {
						getActiveViewOfType: () => MarkdownView | null;
					};
				};
			}).app.workspace;
			workspace.getActiveViewOfType = () => activeView;
			await controller.loadSettings();
			controller.noteActiveMarkdownView(activeView);
			workspace.getActiveViewOfType = () => null;

			const livePreviewTable = createTable(2);
			const readingTable = createTable(2);
			document.body.append(livePreviewTable, readingTable);

			const selection = {
				stableId: key,
				key,
				filePath: "Beautiful Table.md",
				tableIndex: 0,
				lineStart: 4,
				columnCount: 2,
			};

			controller.bindTableElement(createOwner(), livePreviewTable, {
				...selection,
				element: livePreviewTable,
				mode: "live-preview",
			});
			controller.bindTableElement(createOwner(), readingTable, {
				...selection,
				element: readingTable,
				mode: "reading",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			saveData.mockClear();

			await controller.updateColumnWidth(selection.stableId, 0, "360");

			expect(saveData).toHaveBeenCalledTimes(1);
			expect(
				livePreviewTable.querySelector("col")?.style.width,
			).toBe("360px");
			expect(
				readingTable.querySelector("col")?.style.width,
			).toBe("360px");
			expect(readingTable.classList.contains("is-beautiful-table-active")).toBe(false);
		});

		it("logs how many mode bindings receive a column width update", async () => {
			const consoleDebug = vi.spyOn(console, "debug").mockImplementation(() => undefined);
			const key = buildPrimaryTableKey("Beautiful Table.md", 4, 0);
			const {controller} = createController([key]);
			await controller.loadSettings();
			controller.settings.enableDebugLogging = true;

			const livePreviewTable = createTable(2);
			const readingTable = createTable(2);
			document.body.append(livePreviewTable, readingTable);

			const selection = {
				stableId: key,
				key,
				filePath: "Beautiful Table.md",
				tableIndex: 0,
				lineStart: 4,
				columnCount: 2,
			};

			controller.bindTableElement(createOwner(), livePreviewTable, {
				...selection,
				element: livePreviewTable,
				mode: "live-preview",
			});
			controller.bindTableElement(createOwner(), readingTable, {
				...selection,
				element: readingTable,
				mode: "reading",
			});
			await controller.selectTable(selection, {focusSidebar: false});

			await controller.updateColumnWidth(selection.stableId, 0, "340");

			const debugEvents = consoleDebug.mock.calls
				.map(([message]) => {
					if (typeof message !== "string" || !message.includes("style:update-column-width")) {
						return null;
					}

					return JSON.parse(message.replace("[Beautiful Table Debug] ", "")) as {
						event: string;
						bindings: {total: number; reading: number; livePreview: number};
					};
				})
				.filter((entry): entry is {
					event: string;
					bindings: {total: number; reading: number; livePreview: number};
				} => entry !== null);

			expect(debugEvents).toEqual([
				expect.objectContaining({
					event: "style:update-column-width",
					bindings: {
						total: 2,
						reading: 1,
						livePreview: 1,
					},
				}),
			]);
		});

		it("syncs reading mode widths when its metadata line is offset from live preview", async () => {
			const livePreviewKey = buildPrimaryTableKey("Beautiful Table Demo.md", 3, 0);
			const readingKey = buildPrimaryTableKey("Beautiful Table Demo.md", 2, 0);
			const {controller} = createController([livePreviewKey]);
			await controller.loadSettings();

			const livePreviewTable = createTable(5);
			const readingTable = createTable(5);
			document.body.append(livePreviewTable, readingTable);
			const livePreviewSelection = {
				stableId: "stable-live-preview",
				key: livePreviewKey,
				filePath: "Beautiful Table Demo.md",
				tableIndex: 0,
				lineStart: 3,
				columnCount: 5,
			};

			controller.bindTableElement(createOwner(), livePreviewTable, {
				...livePreviewSelection,
				element: livePreviewTable,
				mode: "live-preview",
			});
			const preferredStableId = controller.getPreferredStableIdForRuntimeTable(
				"Beautiful Table Demo.md",
				2,
				0,
				5,
			);
			expect(preferredStableId).toBe("stable-live-preview");

			controller.bindTableElement(createOwner(), readingTable, {
				stableId: preferredStableId ?? "stable-reading",
				key: readingKey,
				filePath: "Beautiful Table Demo.md",
				tableIndex: 0,
				lineStart: 2,
				columnCount: 5,
				element: readingTable,
				mode: "reading",
			});
			await controller.selectTable(livePreviewSelection, {focusSidebar: false});

			await controller.updateColumnWidth("stable-live-preview", 2, "285");

			expect(
				livePreviewTable.querySelectorAll("col")[2]?.style.width,
			).toBe("285px");
			expect(
				readingTable.querySelectorAll("col")[2]?.style.width,
			).toBe("285px");
			expect(readingTable.classList.contains("is-beautiful-table-active")).toBe(false);
		});

		it("keeps adjacent same-width reading tables mapped to their matching live preview table", async () => {
			const {controller} = createController([]);
			await controller.loadSettings();

			const firstLivePreviewTable = createTableFromColumns(
				["Name", "Age", "Join Date", "Notes", "Department"],
				["Michael", "32", "2022-08-20", "Senior engineer", "R&D"],
			);
			const secondLivePreviewTable = createTableFromColumns(
				["Sample ID", "浓度", "RNA 加样量", "无酶水", "总体积"],
				["0H-1", "156.6", "6.4", "7.6", "20.0"],
			);
			document.body.append(firstLivePreviewTable, secondLivePreviewTable);

			const firstLiveSelection = controller.createTableSelection(
				"Beautiful Table Demo.md",
				0,
				3,
				5,
				firstLivePreviewTable,
			);
			const secondLiveSelection = controller.createTableSelection(
				"Beautiful Table Demo.md",
				1,
				10,
				5,
				secondLivePreviewTable,
			);
			controller.bindTableElement(createOwner(), firstLivePreviewTable, {
				...firstLiveSelection,
				element: firstLivePreviewTable,
				mode: "live-preview",
			});
			controller.bindTableElement(createOwner(), secondLivePreviewTable, {
				...secondLiveSelection,
				element: secondLivePreviewTable,
				mode: "live-preview",
			});

			const readingRoot = document.createElement("div");
			readingRoot.className = "markdown-rendered";
			const firstReadingTable = createTableFromColumns(
				["Name", "Age", "Join Date", "Notes", "Department"],
				["Michael", "32", "2022-08-20", "Senior engineer", "R&D"],
			);
			const secondReadingTable = createTableFromColumns(
				["Sample ID", "浓度", "RNA 加样量", "无酶水", "总体积"],
				["0H-1", "156.6", "6.4", "7.6", "20.0"],
			);
			readingRoot.append(firstReadingTable, secondReadingTable);
			document.body.append(readingRoot);

			syncRenderedReadingModeTables(
				createOwner(),
				controller,
				readingRoot,
				"Beautiful Table Demo.md",
				[2, 9],
				new Set<HTMLTableElement>(),
			);

			expect(controller.getBoundTableStableId(firstReadingTable)).toBe(
				firstLiveSelection.stableId,
			);
			expect(controller.getBoundTableStableId(secondReadingTable)).toBe(
				secondLiveSelection.stableId,
			);

			await controller.selectTable(secondLiveSelection, {focusSidebar: false});
			await controller.updateColumnWidth(secondLiveSelection.stableId, 2, "360");

			expect(
				secondReadingTable.querySelectorAll("col")[2]?.style.width,
			).toBe("360px");
			expect(
				firstReadingTable.querySelectorAll("col")[2]?.style.width,
			).not.toBe("360px");
			expect(firstReadingTable.classList.contains("is-beautiful-table-active")).toBe(false);
			expect(secondReadingTable.classList.contains("is-beautiful-table-active")).toBe(false);
		});
	});

	describe("file switch cleanup", () => {
		it("clears active and native selection highlights after switching to another file", async () => {
			const firstKey = buildPrimaryTableKey("Beautiful Table.md", 4, 0);
			const secondKey = buildPrimaryTableKey("Other Note.md", 3, 0);
			const {controller} = createController([firstKey, secondKey]);
			await controller.loadSettings();

			const firstWidget = createWidgetTable(2);
			const secondWidget = createWidgetTable(2);
			document.body.append(firstWidget.widget, secondWidget.widget);

			controller.bindTableElement(createOwner(), firstWidget.table, {
				stableId: firstKey,
				key: firstKey,
				filePath: "Beautiful Table.md",
				tableIndex: 0,
				lineStart: 4,
				columnCount: 2,
				element: firstWidget.table,
				mode: "live-preview",
			});
			controller.bindTableElement(createOwner(), secondWidget.table, {
				stableId: secondKey,
				key: secondKey,
				filePath: "Other Note.md",
				tableIndex: 0,
				lineStart: 3,
				columnCount: 2,
				element: secondWidget.table,
				mode: "live-preview",
			});

			await controller.selectTable(
				{
					stableId: firstKey,
					key: firstKey,
					filePath: "Beautiful Table.md",
					tableIndex: 0,
					lineStart: 4,
					columnCount: 2,
				},
				{focusSidebar: false},
			);
			controller.syncSelectedColumnFromCell(firstWidget.table.rows[1]?.cells[1] ?? null);

			// 模拟 CodeMirror 自己留下的选中态，确保切文件时也会清理。
			firstWidget.widget.classList.add("is-selected", "mod-dragging");
			const selectedCell = firstWidget.table.rows[1]?.cells[1];
			selectedCell?.classList.add("is-selected", "mod-active-col-handle");

			expect(controller.getSelectedTable()).toMatchObject({
				key: firstKey,
				filePath: "Beautiful Table.md",
			});
			expect(controller.getSelectedTableColumnIndex()).toBe(1);
			expect(firstWidget.table.classList.contains("is-beautiful-table-active")).toBe(true);
			expect(secondWidget.table.classList.contains("is-beautiful-table-active")).toBe(false);

			controller.syncSelectedTableForFileChange({path: "Other Note.md"} as never);

			expect(controller.getSelectedTable()).toBeNull();
			expect(controller.getSelectedTableColumnIndex()).toBeNull();
			expect(firstWidget.table.classList.contains("is-beautiful-table-active")).toBe(false);
			expect(secondWidget.table.classList.contains("is-beautiful-table-active")).toBe(false);
			expect(firstWidget.widget.classList.contains("is-selected")).toBe(false);
			expect(firstWidget.widget.classList.contains("mod-dragging")).toBe(false);
			expect(selectedCell?.classList.contains("is-selected")).toBe(false);
			expect(selectedCell?.classList.contains("mod-active-col-handle")).toBe(false);
		});
	});

	describe("debug logging", () => {
		it("does not print noisy diagnostics for ordinary clean binds", async () => {
			const consoleDebug = vi
				.spyOn(console, "debug")
				.mockImplementation(() => undefined);
			const controller = new BeautifulTableController(
				createMathControllerHost({
					settings: {
						enableDebugLogging: true,
					},
				}) as never,
			);
			await controller.loadSettings();

			const table = createTable(2);
			const selection = controller.createTableSelection(
				"Beautiful Table.md",
				0,
				4,
				2,
				table,
			);
			controller.settings.tableStylesById[selection.stableId] = {
				...DEFAULT_TABLE_STYLE,
				columnWidths: ["90px", "100px"],
			};

			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			expect(consoleDebug).not.toHaveBeenCalled();
		});

		it("does not log unchanged style remaps for settled source-matched binds", async () => {
			const consoleDebug = vi
				.spyOn(console, "debug")
				.mockImplementation(() => undefined);
			const {controller, file} = createColumnMoveControllerWithSourceEditor(
				"Beautiful Table.md",
				[
					"# Staff",
					"",
					"| H1 | H2 |",
					"| --- | --- |",
					"| R1 | R2 |",
					"",
					"tail",
				].join("\n"),
			);
			await controller.loadSettings();
			controller.settings.enableDebugLogging = true;

			const table = createTable(2);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 2, table);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			controller.settings.tableStylesById[selection.stableId] = {
				...DEFAULT_TABLE_STYLE,
				columnWidths: ["90px", "100px"],
			};

			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			expect(parseBeautifulTableDebugEvents(consoleDebug)).toEqual([]);
		});
	});

	describe("style key migration", () => {
		it("migrates a legacy index key directly to the stable line key", async () => {
			const legacyKey = buildLegacyTableKey("Beautiful Table.md", 0);
			const stableKey = buildPrimaryTableKey("Beautiful Table.md", 4, 0);
			const {controller, saveData} = createController([legacyKey]);
			await controller.loadSettings();

			expect(controller.buildTableKey("Beautiful Table.md", 4, 0)).toBe(stableKey);
			expect(controller.settings.tableStyles[stableKey]).toEqual(DEFAULT_TABLE_STYLE);
			expect(controller.settings.tableStyles[legacyKey]).toBeUndefined();
			expect(saveData).toHaveBeenCalledTimes(1);
		});

		it("migrates legacy keys through the pending key until line metadata is available", async () => {
			const legacyKey = buildLegacyTableKey("Beautiful Table.md", 0);
			const pendingKey = buildPrimaryTableKey(
				"Beautiful Table.md",
				UNKNOWN_TABLE_LINE_START,
				0,
			);
			const stableKey = buildPrimaryTableKey("Beautiful Table.md", 4, 0);
			const {controller, saveData} = createController([legacyKey]);
			await controller.loadSettings();

			expect(
				controller.buildTableKey(
					"Beautiful Table.md",
					UNKNOWN_TABLE_LINE_START,
					0,
				),
			).toBe(pendingKey);
			expect(controller.settings.tableStyles[pendingKey]).toEqual(DEFAULT_TABLE_STYLE);
			expect(controller.settings.tableStyles[legacyKey]).toBeUndefined();
			expect(saveData).toHaveBeenCalledTimes(1);

			expect(controller.buildTableKey("Beautiful Table.md", 4, 0)).toBe(stableKey);
			expect(controller.settings.tableStyles[stableKey]).toEqual(DEFAULT_TABLE_STYLE);
			expect(controller.settings.tableStyles[pendingKey]).toBeUndefined();
			expect(saveData).toHaveBeenCalledTimes(2);
		});

		it("migrates a styled table when insertion shifts both line and index", async () => {
			const oldKey = buildPrimaryTableKey("Beautiful Table.md", 4, 0);
			const newKey = buildPrimaryTableKey("Beautiful Table.md", 10, 1);
			const {controller, saveData} = createController([oldKey]);
			await controller.loadSettings();

			controller.settings.tableStyles[oldKey] = {
				...DEFAULT_TABLE_STYLE,
				compact: false,
				borderRadius: 12,
				columnWidths: ["140px", "220px"],
			};

			const wrapper = document.createElement("div");
			const oldTable = createTable(2);
			const newTable = createTable(2);
			wrapper.append(oldTable);
			document.body.append(wrapper);
			const oldSelection = controller.createTableSelection(
				"Beautiful Table.md",
				0,
				4,
				2,
				oldTable,
			);

			controller.bindTableElement(createOwner(), oldTable, {
				...oldSelection,
				element: oldTable,
				mode: "live-preview",
			});

			wrapper.replaceChild(
				newTable,
				oldTable.closest(".beautiful-table-scroll-container") ?? oldTable,
			);
			const newSelection = controller.createTableSelection(
				"Beautiful Table.md",
				1,
				10,
				2,
				newTable,
			);

			controller.bindTableElement(createOwner(), newTable, {
				...newSelection,
				element: newTable,
				mode: "live-preview",
			});

			expect(controller.settings.tableStyles[oldKey]).toBeUndefined();
			expect(newSelection.stableId).toBe(oldSelection.stableId);
			expect(controller.settings.tableStylesById[oldSelection.stableId]).toMatchObject({
				compact: false,
				borderRadius: 12,
				columnWidths: ["140px", "220px"],
			});
			expect(newTable.style.width).toBe("360px");
			expect(saveData).toHaveBeenCalledTimes(1);
		});
	});

	describe("column source rewrite", () => {
		it("moves columns through a focused editor transaction and exits table selection", async () => {
			const {controller, file, focus, replaceRange, transaction, getSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					[
						"# Staff",
						"",
						"| Name | Age | Notes |",
						"| --- | --- | --- |",
						"| Michael | 32 | Lead |",
						"",
						"tail",
					].join("\n"),
				);
			await controller.loadSettings();

			const didMove = await controller.moveSelectedTableColumn(
				createSelection(file.path, 0, 2, 3),
				0,
				1,
			);

			const replacement = [
				"| Age | Name | Notes |",
				"| --- | --- | --- |",
				"| 32 | Michael | Lead |",
			].join("\n");
			expect(didMove).toBe(true);
			expect(replaceRange).not.toHaveBeenCalled();
			expect(transaction).toHaveBeenCalledTimes(1);
			expect(transaction).toHaveBeenCalledWith(
				{
					changes: [
						{
							from: {line: 2, ch: 0},
							to: {line: 4, ch: "| Michael | 32 | Lead |".length},
							text: replacement,
						},
					],
					selection: {from: {line: 5, ch: 0}},
				},
				"beautiful-table-column-move",
			);
			expect(focus).toHaveBeenCalledTimes(1);
			expect(getSource()).toBe(
				[
					"# Staff",
					"",
					replacement,
					"",
					"tail",
				].join("\n"),
			);
		});

		it("moves column widths with columns through the plugin", async () => {
			const {controller, file} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					[
						"# Staff",
						"",
						"| Name | Age | Notes |",
						"| --- | --- | --- |",
						"| Michael | 32 | Lead |",
						"",
						"tail",
					].join("\n"),
				);
			await controller.loadSettings();

			const selection = createSelection(file.path, 0, 2, 3);
			controller.settings.tableStylesById[selection.stableId] = {
				...DEFAULT_TABLE_STYLE,
				columnWidths: ["120px", "80px", "260px"],
			};

			const didMove = await controller.moveSelectedTableColumn(selection, 0, 2);

			expect(didMove).toBe(true);
			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths,
			).toEqual(["80px", "260px", "120px"]);
		});

		it("commits native live-preview column reorders immediately for undo", async () => {
			const {controller, file, focus, replaceRange, transaction, getSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					[
						"# Staff",
						"",
						"| H1 | H2 | H3 |",
						"| --- | --- | --- |",
						"| R1 | R2 | R3 |",
						"",
						"tail",
					].join("\n"),
				);
			await controller.loadSettings();

			const table = createTable(3);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 3, table);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			table.tHead!.rows[0]!.cells[0]!.textContent = "H2";
			table.tHead!.rows[0]!.cells[1]!.textContent = "H1";
			table.tBodies[0]!.rows[0]!.cells[0]!.textContent = "R2";
			table.tBodies[0]!.rows[0]!.cells[1]!.textContent = "R1";

			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			const replacement = [
				"| H2 | H1 | H3 |",
				"| --- | --- | --- |",
				"| R2 | R1 | R3 |",
			].join("\n");
			expect(replaceRange).not.toHaveBeenCalled();
			expect(transaction).toHaveBeenCalledWith(
				{
					changes: [
						{
							from: {line: 2, ch: 0},
							to: {line: 4, ch: "| R1 | R2 | R3 |".length},
							text: replacement,
						},
					],
					selection: {from: {line: 5, ch: 0}},
				},
				"beautiful-table-native-column-order",
			);
			expect(focus).toHaveBeenCalled();
			expect(getSource()).toBe(
				[
					"# Staff",
					"",
					replacement,
					"",
					"tail",
				].join("\n"),
			);
		});

		it("clears native table selection after a native column reorder so undo reaches the editor", async () => {
			const {controller, file, focus, setCursor} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					[
						"# Staff",
						"",
						"| H1 | H2 | H3 |",
						"| --- | --- | --- |",
						"| R1 | R2 | R3 |",
						"",
						"tail",
					].join("\n"),
				);
			await controller.loadSettings();

			const {widget, table} = createWidgetTable(3);
			document.body.append(widget);
			const selection = controller.createTableSelection(file.path, 0, 2, 3, table);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			widget.addClass("is-selected", "is-dragging", "mod-dragging");
			table.tHead!.rows[0]!.cells[0]!.addClass("mod-active-col-handle", "is-selected");
			table.tHead!.rows[0]!.cells[1]!.addClass("mod-dragging", "start");
			const range = document.createRange();
			range.selectNodeContents(widget);
			window.getSelection()?.removeAllRanges();
			window.getSelection()?.addRange(range);

			table.tHead!.rows[0]!.cells[0]!.textContent = "H2";
			table.tHead!.rows[0]!.cells[1]!.textContent = "H1";
			table.tBodies[0]!.rows[0]!.cells[0]!.textContent = "R2";
			table.tBodies[0]!.rows[0]!.cells[1]!.textContent = "R1";
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await waitForAnimationFrame();

			expect(focus).toHaveBeenCalled();
			expect(setCursor).toHaveBeenCalledWith({line: 5, ch: 0});
			expect(window.getSelection()?.rangeCount).toBe(0);
			expect(widget.classList.contains("is-selected")).toBe(false);
			expect(widget.classList.contains("is-dragging")).toBe(false);
			expect(widget.classList.contains("mod-dragging")).toBe(false);
			expect(table.tHead!.rows[0]!.cells[0]!.classList.contains("mod-active-col-handle")).toBe(false);
			expect(table.tHead!.rows[0]!.cells[0]!.classList.contains("is-selected")).toBe(false);
			expect(table.tHead!.rows[0]!.cells[1]!.classList.contains("mod-dragging")).toBe(false);
			expect(table.tHead!.rows[0]!.cells[1]!.classList.contains("start")).toBe(false);
		});

		it("moves rendered column widths with native live-preview column reorder", async () => {
			const source = [
				"# Staff",
				"",
				"| Name | Age | Notes | Join Date | Department |",
				"| :------ | --- | ------------------------------- | ---------- | ---------- |",
				"| Michael | 32 | Senior engineer, team lead | 2022-08-20 | R&D |",
				"| John | 18 | Intern, full-time offer pending | 2023-01-15 | Product |",
				"| Robert | 30 | On parental leave until May | 2021-11-05 | Operations |",
				"| David | 25 | Remote, based in Austin | 2024-03-10 | Design |",
				"",
				"tail",
			].join("\n");
			const {controller, file} =
				createColumnMoveControllerWithSourceEditor("Beautiful Table.md", source);
			await controller.loadSettings();

			const table = createStaffTable();
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 5, table);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			controller.settings.tableStylesById[selection.stableId] = {
				...DEFAULT_TABLE_STYLE,
				columnWidths: ["120px", "80px", "260px", "160px", "150px"],
			};
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			const readRenderedWidths = (): string[] =>
				Array.from(table.querySelectorAll("col")).map(
					(col) => (col as HTMLTableColElement).style.width,
				);
			const reorderedValuesByRow = Array.from(table.rows).map((row) => {
				const values = Array.from(row.cells).map((cell) => cell.textContent ?? "");
				return [values[2], values[0], values[1], values[3], values[4]];
			});
			for (const [rowIndex, row] of Array.from(table.rows).entries()) {
				const reorderedValues = reorderedValuesByRow[rowIndex] ?? [];
				for (const [cellIndex, cell] of Array.from(row.cells).entries()) {
					cell.textContent = reorderedValues[cellIndex] ?? "";
				}
			}

			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			expect(readRenderedWidths()).toEqual([
				"260px",
				"120px",
				"80px",
				"160px",
				"150px",
			]);
			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths,
			).toEqual(["260px", "120px", "80px", "160px", "150px"]);
		});

		it("moves non-empty wide and narrow column widths with native reorder", async () => {
			const initialSource = [
				"# Products",
				"",
				"| Product Description | Qty |",
				"| --- | --- |",
				"| Very long product description for width identity | 2 |",
				"| Another long description cell | 5 |",
				"",
				"tail",
			].join("\n");
			const swappedSource = [
				"# Products",
				"",
				"| Qty | Product Description |",
				"| --- | --- |",
				"| 2 | Very long product description for width identity |",
				"| 5 | Another long description cell |",
				"",
				"tail",
			].join("\n");
			const {controller, file, getSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					initialSource,
				);
			await controller.loadSettings();

			const table = createTableFromRows(
				["Product Description", "Qty"],
				[
					["Very long product description for width identity", "2"],
					["Another long description cell", "5"],
				],
			);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 2, table);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			controller.settings.tableStylesById[selection.stableId] = {
				...DEFAULT_TABLE_STYLE,
				columnWidths: ["320px", "80px"],
			};
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			const readRenderedWidths = (): string[] =>
				Array.from(
					table.querySelectorAll("colgroup[data-beautiful-generated='true'] col"),
				).map((col) => (col as HTMLTableColElement).style.width);
			const expectWidths = (widths: string[]): void => {
				expect(
					controller.settings.tableStylesById[selection.stableId]?.columnWidths,
				).toEqual(widths);
				expect(readRenderedWidths()).toEqual(widths);
				expect(widths.filter((width) => width === "320px")).toHaveLength(1);
			};

			expectWidths(["320px", "80px"]);

			table.tHead!.rows[0]!.cells[0]!.textContent = "Qty";
			table.tHead!.rows[0]!.cells[1]!.textContent = "Product Description";
			table.tBodies[0]!.rows[0]!.cells[0]!.textContent = "2";
			table.tBodies[0]!.rows[0]!.cells[1]!.textContent =
				"Very long product description for width identity";
			table.tBodies[0]!.rows[1]!.cells[0]!.textContent = "5";
			table.tBodies[0]!.rows[1]!.cells[1]!.textContent =
				"Another long description cell";
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			expect(getSource()).toBe(swappedSource);
			expectWidths(["80px", "320px"]);
		});

		it("keeps non-empty wide and narrow widths stable across repeated native swaps", async () => {
			const initialSource = [
				"# Products",
				"",
				"| Product Description | Qty |",
				"| --- | --- |",
				"| Very long product description for width identity | 2 |",
				"| Another long description cell | 5 |",
				"",
				"tail",
			].join("\n");
			const swappedSource = [
				"# Products",
				"",
				"| Qty | Product Description |",
				"| --- | --- |",
				"| 2 | Very long product description for width identity |",
				"| 5 | Another long description cell |",
				"",
				"tail",
			].join("\n");
			const {controller, file, getSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					initialSource,
				);
			await controller.loadSettings();

			const table = createTableFromRows(
				["Product Description", "Qty"],
				[
					["Very long product description for width identity", "2"],
					["Another long description cell", "5"],
				],
			);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 2, table);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			controller.settings.tableStylesById[selection.stableId] = {
				...DEFAULT_TABLE_STYLE,
				columnWidths: ["320px", "80px"],
			};
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			const setTableRows = (wideFirst: boolean): void => {
				const headers = wideFirst
					? ["Product Description", "Qty"]
					: ["Qty", "Product Description"];
				const rows = wideFirst
					? [
						["Very long product description for width identity", "2"],
						["Another long description cell", "5"],
					]
					: [
						["2", "Very long product description for width identity"],
						["5", "Another long description cell"],
					];

				for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
					table.tHead!.rows[0]!.cells[columnIndex]!.textContent = headers[columnIndex]!;
				}
				for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
					for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
						table.tBodies[0]!.rows[rowIndex]!.cells[columnIndex]!.textContent =
							rows[rowIndex]![columnIndex]!;
					}
				}
			};
			const readRenderedWidths = (): string[] =>
				Array.from(
					table.querySelectorAll("colgroup[data-beautiful-generated='true'] col"),
				).map((col) => (col as HTMLTableColElement).style.width);
			const expectWidths = (widths: string[], source: string): void => {
				expect(getSource()).toBe(source);
				expect(
					controller.settings.tableStylesById[selection.stableId]?.columnWidths,
				).toEqual(widths);
				expect(readRenderedWidths()).toEqual(widths);
				expect(widths.filter((width) => width === "320px")).toHaveLength(1);
				expect(widths.filter((width) => width === "80px")).toHaveLength(1);
			};
			const rebind = (): void => {
				controller.bindTableElement(createOwner(), table, {
					...selection,
					element: table,
					mode: "live-preview",
				});
			};

			expectWidths(["320px", "80px"], initialSource);

			setTableRows(false);
			rebind();
			expectWidths(["80px", "320px"], swappedSource);

			setTableRows(true);
			rebind();
			expectWidths(["320px", "80px"], initialSource);

			setTableRows(false);
			rebind();
			expectWidths(["80px", "320px"], swappedSource);

			setTableRows(true);
			rebind();
			expectWidths(["320px", "80px"], initialSource);
		});

		it("moves sidebar-updated wide and narrow widths after native reorder and widget rebuild", async () => {
			const initialSource = [
				"# Products",
				"",
				"| Product Description | Qty |",
				"| --- | --- |",
				"| Very long product description for width identity | 2 |",
				"| Another long description cell | 5 |",
				"",
				"tail",
			].join("\n");
			const swappedSource = [
				"# Products",
				"",
				"| Qty | Product Description |",
				"| --- | --- |",
				"| 2 | Very long product description for width identity |",
				"| 5 | Another long description cell |",
				"",
				"tail",
			].join("\n");
			const {controller, file, getSource, setSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					initialSource,
				);
			await controller.loadSettings();

			let table = createTableFromRows(
				["Product Description", "Qty"],
				[
					["Very long product description for width identity", "2"],
					["Another long description cell", "5"],
				],
			);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 2, table);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			await controller.updateColumnWidth(selection.stableId, 0, "320");
			await controller.updateColumnWidth(selection.stableId, 1, "80");

			const readRenderedWidths = (): string[] =>
				Array.from(
					table.querySelectorAll("colgroup[data-beautiful-generated='true'] col"),
				).map((col) => (col as HTMLTableColElement).style.width);
			const expectWidths = (widths: string[]): void => {
				expect(
					controller.settings.tableStylesById[selection.stableId]?.columnWidths,
				).toEqual(widths);
				expect(readRenderedWidths()).toEqual(widths);
				expect(widths.filter((width) => width === "320px")).toHaveLength(1);
				expect(widths.filter((width) => width === "80px")).toHaveLength(1);
			};

			expectWidths(["320px", "80px"]);

			table.tHead!.rows[0]!.cells[0]!.textContent = "Qty";
			table.tHead!.rows[0]!.cells[1]!.textContent = "Product Description";
			table.tBodies[0]!.rows[0]!.cells[0]!.textContent = "2";
			table.tBodies[0]!.rows[0]!.cells[1]!.textContent =
				"Very long product description for width identity";
			table.tBodies[0]!.rows[1]!.cells[0]!.textContent = "5";
			table.tBodies[0]!.rows[1]!.cells[1]!.textContent =
				"Another long description cell";
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			expect(getSource()).toBe(swappedSource);
			expectWidths(["80px", "320px"]);

			table.remove();
			table = createTableFromRows(
				["Qty", "Product Description"],
				[
					["2", "Very long product description for width identity"],
					["5", "Another long description cell"],
				],
			);
			document.body.append(table);
			setSource(swappedSource);
			const rebuiltSelection = controller.createTableSelection(file.path, 0, 2, 2, table);
			expect(rebuiltSelection.stableId).toBe(selection.stableId);
			controller.bindTableElement(createOwner(), table, {
				...rebuiltSelection,
				element: table,
				mode: "live-preview",
			});

			expectWidths(["80px", "320px"]);
		});

		it("keeps reset-derived wide and narrow widths unique across repeated native swaps", async () => {
			const initialSource = [
				"# Products",
				"",
				"| Product Description | Qty |",
				"| --- | --- |",
				"| Very long product description for width identity | 2 |",
				"| Another long description cell | 5 |",
				"",
				"tail",
			].join("\n");
			const swappedSource = [
				"# Products",
				"",
				"| Qty | Product Description |",
				"| --- | --- |",
				"| 2 | Very long product description for width identity |",
				"| 5 | Another long description cell |",
				"",
				"tail",
			].join("\n");
			const {controller, file, getSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					initialSource,
				);
			await controller.loadSettings();

			const table = createTableFromRows(
				["Product Description", "Qty"],
				[
					["Very long product description for width identity", "2"],
					["Another long description cell", "5"],
				],
			);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 2, table);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			await controller.resetTableStyle(selection.stableId);
			const resetWidths = [
				...(controller.settings.tableStylesById[selection.stableId]?.columnWidths ?? []),
			];
			expect(resetWidths).toHaveLength(2);
			expect(Number.parseInt(resetWidths[0] ?? "0", 10)).toBeGreaterThan(
				Number.parseInt(resetWidths[1] ?? "0", 10),
			);

			const setTableRows = (wideFirst: boolean): void => {
				const headers = wideFirst
					? ["Product Description", "Qty"]
					: ["Qty", "Product Description"];
				const rows = wideFirst
					? [
						["Very long product description for width identity", "2"],
						["Another long description cell", "5"],
					]
					: [
						["2", "Very long product description for width identity"],
						["5", "Another long description cell"],
					];

				for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
					table.tHead!.rows[0]!.cells[columnIndex]!.textContent = headers[columnIndex]!;
				}
				for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
					for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
						table.tBodies[0]!.rows[rowIndex]!.cells[columnIndex]!.textContent =
							rows[rowIndex]![columnIndex]!;
					}
				}
			};
			const readRenderedWidths = (): string[] =>
				Array.from(
					table.querySelectorAll("colgroup[data-beautiful-generated='true'] col"),
				).map((col) => (col as HTMLTableColElement).style.width);
			const expectWidths = (widths: string[], source: string): void => {
				expect(getSource()).toBe(source);
				expect(
					controller.settings.tableStylesById[selection.stableId]?.columnWidths,
				).toEqual(widths);
				expect(readRenderedWidths()).toEqual(widths);
				expect(new Set(widths).size).toBe(2);
			};
			const rebind = (): void => {
				controller.bindTableElement(createOwner(), table, {
					...selection,
					element: table,
					mode: "live-preview",
				});
			};

			expectWidths(resetWidths, initialSource);

			setTableRows(false);
			rebind();
			expectWidths([resetWidths[1]!, resetWidths[0]!], swappedSource);

			setTableRows(true);
			rebind();
			expectWidths(resetWidths, initialSource);

			setTableRows(false);
			rebind();
			expectWidths([resetWidths[1]!, resetWidths[0]!], swappedSource);
		});

		it("ignores transient duplicate-column DOM while dragging wide and narrow columns", async () => {
			const initialSource = [
				"# Products",
				"",
				"| Product Description | Qty |",
				"| --- | --- |",
				"| Very long product description for width identity | 2 |",
				"| Another long description cell | 5 |",
				"",
				"tail",
			].join("\n");
			const swappedSource = [
				"# Products",
				"",
				"| Qty | Product Description |",
				"| --- | --- |",
				"| 2 | Very long product description for width identity |",
				"| 5 | Another long description cell |",
				"",
				"tail",
			].join("\n");
			const {controller, file, getSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					initialSource,
				);
			await controller.loadSettings();

			const table = createTableFromRows(
				["Product Description", "Qty"],
				[
					["Very long product description for width identity", "2"],
					["Another long description cell", "5"],
				],
			);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 2, table);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			await controller.updateColumnWidth(selection.stableId, 0, "320");
			await controller.updateColumnWidth(selection.stableId, 1, "80");

			const setTableRows = (headers: string[], rows: string[][]): void => {
				for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
					table.tHead!.rows[0]!.cells[columnIndex]!.textContent = headers[columnIndex]!;
				}
				for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
					for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
						table.tBodies[0]!.rows[rowIndex]!.cells[columnIndex]!.textContent =
							rows[rowIndex]![columnIndex]!;
					}
				}
			};
			const readRenderedWidths = (): string[] =>
				Array.from(
					table.querySelectorAll("colgroup[data-beautiful-generated='true'] col"),
				).map((col) => (col as HTMLTableColElement).style.width);
			const expectWidths = (widths: string[]): void => {
				expect(
					controller.settings.tableStylesById[selection.stableId]?.columnWidths,
				).toEqual(widths);
				expect(readRenderedWidths()).toEqual(widths);
				expect(widths.filter((width) => width === "320px")).toHaveLength(1);
				expect(widths.filter((width) => width === "80px")).toHaveLength(1);
			};

			expectWidths(["320px", "80px"]);

			setTableRows(
				["Product Description", "Product Description"],
				[
					[
						"Very long product description for width identity",
						"Very long product description for width identity",
					],
					["Another long description cell", "Another long description cell"],
				],
			);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			setTableRows(
				["Qty", "Product Description"],
				[
					["2", "Very long product description for width identity"],
					["5", "Another long description cell"],
				],
			);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			expect(getSource()).toBe(swappedSource);
			expectWidths(["80px", "320px"]);
		});

		it("remaps widths when source swaps before the live-preview DOM settles", async () => {
			const initialSource = [
				"# Products",
				"",
				"| Product Description | Qty |",
				"| --- | --- |",
				"| Very long product description for width identity | 2 |",
				"| Another long description cell | 5 |",
				"",
				"tail",
			].join("\n");
			const swappedSource = [
				"# Products",
				"",
				"| Qty | Product Description |",
				"| --- | --- |",
				"| 2 | Very long product description for width identity |",
				"| 5 | Another long description cell |",
				"",
				"tail",
			].join("\n");
			const {controller, file, getSource, setSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					initialSource,
				);
			await controller.loadSettings();

			const table = createTableFromRows(
				["Product Description", "Qty"],
				[
					["Very long product description for width identity", "2"],
					["Another long description cell", "5"],
				],
			);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 2, table);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			await controller.updateColumnWidth(selection.stableId, 0, "320");
			await controller.updateColumnWidth(selection.stableId, 1, "80");

			const readRenderedWidths = (): string[] =>
				Array.from(
					table.querySelectorAll("colgroup[data-beautiful-generated='true'] col"),
				).map((col) => (col as HTMLTableColElement).style.width);
			const expectWidths = (widths: string[]): void => {
				expect(
					controller.settings.tableStylesById[selection.stableId]?.columnWidths,
				).toEqual(widths);
				expect(readRenderedWidths()).toEqual(widths);
			};

			setSource(swappedSource);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			expect(getSource()).toBe(swappedSource);
			expectWidths(["320px", "80px"]);

			table.tHead!.rows[0]!.cells[0]!.textContent = "Qty";
			table.tHead!.rows[0]!.cells[1]!.textContent = "Product Description";
			table.tBodies[0]!.rows[0]!.cells[0]!.textContent = "2";
			table.tBodies[0]!.rows[0]!.cells[1]!.textContent =
				"Very long product description for width identity";
			table.tBodies[0]!.rows[1]!.cells[0]!.textContent = "5";
			table.tBodies[0]!.rows[1]!.cells[1]!.textContent =
				"Another long description cell";
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			expect(getSource()).toBe(swappedSource);
			expectWidths(["80px", "320px"]);
		});

		it("remaps widths when source swaps before a transient duplicate-column DOM", async () => {
			const initialSource = [
				"# Products",
				"",
				"| Product Description | Qty |",
				"| --- | --- |",
				"| Very long product description for width identity | 2 |",
				"| Another long description cell | 5 |",
				"",
				"tail",
			].join("\n");
			const swappedSource = [
				"# Products",
				"",
				"| Qty | Product Description |",
				"| --- | --- |",
				"| 2 | Very long product description for width identity |",
				"| 5 | Another long description cell |",
				"",
				"tail",
			].join("\n");
			const {controller, file, getSource, setSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					initialSource,
				);
			await controller.loadSettings();

			const table = createTableFromRows(
				["Product Description", "Qty"],
				[
					["Very long product description for width identity", "2"],
					["Another long description cell", "5"],
				],
			);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 2, table);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			await controller.updateColumnWidth(selection.stableId, 0, "320");
			await controller.updateColumnWidth(selection.stableId, 1, "80");

			const setTableRows = (headers: string[], rows: string[][]): void => {
				for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
					table.tHead!.rows[0]!.cells[columnIndex]!.textContent = headers[columnIndex]!;
				}
				for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
					for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
						table.tBodies[0]!.rows[rowIndex]!.cells[columnIndex]!.textContent =
							rows[rowIndex]![columnIndex]!;
					}
				}
			};
			const readRenderedWidths = (): string[] =>
				Array.from(
					table.querySelectorAll("colgroup[data-beautiful-generated='true'] col"),
				).map((col) => (col as HTMLTableColElement).style.width);
			const expectWidths = (widths: string[]): void => {
				expect(
					controller.settings.tableStylesById[selection.stableId]?.columnWidths,
				).toEqual(widths);
				expect(readRenderedWidths()).toEqual(widths);
				expect(widths.filter((width) => width === "320px")).toHaveLength(1);
				expect(widths.filter((width) => width === "80px")).toHaveLength(1);
			};

			setSource(swappedSource);
			setTableRows(
				["Product Description", "Product Description"],
				[
					[
						"Very long product description for width identity",
						"Very long product description for width identity",
					],
					["Another long description cell", "Another long description cell"],
				],
			);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			setTableRows(
				["Qty", "Product Description"],
				[
					["2", "Very long product description for width identity"],
					["5", "Another long description cell"],
				],
			);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			expect(getSource()).toBe(swappedSource);
			expectWidths(["80px", "320px"]);
		});

		it("remaps widths when Obsidian rebuilds directly into the source-swapped DOM", async () => {
			const initialSource = [
				"# Products",
				"",
				"| Product Description | Qty |",
				"| --- | --- |",
				"| Very long product description for width identity | 2 |",
				"| Another long description cell | 5 |",
				"",
				"tail",
			].join("\n");
			const swappedSource = [
				"# Products",
				"",
				"| Qty | Product Description |",
				"| --- | --- |",
				"| 2 | Very long product description for width identity |",
				"| 5 | Another long description cell |",
				"",
				"tail",
			].join("\n");
			const {controller, file, getSource, setSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					initialSource,
				);
			await controller.loadSettings();

			let table = createTableFromRows(
				["Product Description", "Qty"],
				[
					["Very long product description for width identity", "2"],
					["Another long description cell", "5"],
				],
			);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 2, table);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			await controller.updateColumnWidth(selection.stableId, 0, "320");
			await controller.updateColumnWidth(selection.stableId, 1, "80");

			table.remove();
			setSource(swappedSource);
			table = createTableFromRows(
				["Qty", "Product Description"],
				[
					["2", "Very long product description for width identity"],
					["5", "Another long description cell"],
				],
			);
			document.body.append(table);
			const rebuiltSelection = controller.createTableSelection(
				file.path,
				0,
				2,
				2,
				table,
				{preferredStableId: selection.stableId},
			);
			expect(rebuiltSelection.stableId).toBe(selection.stableId);
			controller.bindTableElement(createOwner(), table, {
				...rebuiltSelection,
				element: table,
				mode: "live-preview",
			});

			const renderedWidths = Array.from(
				table.querySelectorAll("colgroup[data-beautiful-generated='true'] col"),
			).map((col) => (col as HTMLTableColElement).style.width);

			expect(getSource()).toBe(swappedSource);
			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths,
			).toEqual(["80px", "320px"]);
			expect(renderedWidths).toEqual(["80px", "320px"]);
		});

		it("remaps widths after a source-matched partial column swap settles", async () => {
			const initialSource = [
				"# Products",
				"",
				"| Product Description | Qty |",
				"| --- | --- |",
				"| Very long product description for width identity | 2 |",
				"| Another long description cell | 5 |",
				"",
				"tail",
			].join("\n");
			const partialSwapSource = [
				"# Products",
				"",
				"| Qty | Product Description |",
				"| --- | --- |",
				"| Very long product description for width identity | 2 |",
				"| Another long description cell | 5 |",
				"",
				"tail",
			].join("\n");
			const swappedSource = [
				"# Products",
				"",
				"| Qty | Product Description |",
				"| --- | --- |",
				"| 2 | Very long product description for width identity |",
				"| 5 | Another long description cell |",
				"",
				"tail",
			].join("\n");
			const {controller, file, getSource, setSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					initialSource,
				);
			await controller.loadSettings();

			const table = createTableFromRows(
				["Product Description", "Qty"],
				[
					["Very long product description for width identity", "2"],
					["Another long description cell", "5"],
				],
			);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 2, table);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			await controller.updateColumnWidth(selection.stableId, 0, "320");
			await controller.updateColumnWidth(selection.stableId, 1, "80");

			const setTableRows = (headers: string[], rows: string[][]): void => {
				for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
					table.tHead!.rows[0]!.cells[columnIndex]!.textContent = headers[columnIndex]!;
				}
				for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
					for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
						table.tBodies[0]!.rows[rowIndex]!.cells[columnIndex]!.textContent =
							rows[rowIndex]![columnIndex]!;
					}
				}
			};
			const readRenderedWidths = (): string[] =>
				Array.from(
					table.querySelectorAll("colgroup[data-beautiful-generated='true'] col"),
				).map((col) => (col as HTMLTableColElement).style.width);
			const expectWidths = (widths: string[]): void => {
				expect(
					controller.settings.tableStylesById[selection.stableId]?.columnWidths,
				).toEqual(widths);
				expect(readRenderedWidths()).toEqual(widths);
			};

			setSource(partialSwapSource);
			setTableRows(
				["Qty", "Product Description"],
				[
					["Very long product description for width identity", "2"],
					["Another long description cell", "5"],
				],
			);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			expect(getSource()).toBe(partialSwapSource);
			expectWidths(["320px", "80px"]);

			setSource(swappedSource);
			setTableRows(
				["Qty", "Product Description"],
				[
					["2", "Very long product description for width identity"],
					["5", "Another long description cell"],
				],
			);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			expect(getSource()).toBe(swappedSource);
			expectWidths(["80px", "320px"]);
		});

		it("keeps style basis fresh after a normal body edit before swapping columns", async () => {
			const initialSource = [
				"# Products",
				"",
				"| Product Description | Qty |",
				"| --- | --- |",
				"| Very long product description for width identity | 2 |",
				"| Another long description cell | 5 |",
				"",
				"tail",
			].join("\n");
			const editedSource = [
				"# Products",
				"",
				"| Product Description | Qty |",
				"| --- | --- |",
				"| Edited long product description for width identity | 2 |",
				"| Another long description cell | 5 |",
				"",
				"tail",
			].join("\n");
			const swappedSource = [
				"# Products",
				"",
				"| Qty | Product Description |",
				"| --- | --- |",
				"| 2 | Edited long product description for width identity |",
				"| 5 | Another long description cell |",
				"",
				"tail",
			].join("\n");
			const {controller, file, getSource, setSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					initialSource,
				);
			await controller.loadSettings();

			const table = createTableFromRows(
				["Product Description", "Qty"],
				[
					["Very long product description for width identity", "2"],
					["Another long description cell", "5"],
				],
			);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 2, table);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			await controller.updateColumnWidth(selection.stableId, 0, "320");
			await controller.updateColumnWidth(selection.stableId, 1, "80");

			const setTableRows = (headers: string[], rows: string[][]): void => {
				for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
					table.tHead!.rows[0]!.cells[columnIndex]!.textContent = headers[columnIndex]!;
				}
				for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
					for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
						table.tBodies[0]!.rows[rowIndex]!.cells[columnIndex]!.textContent =
							rows[rowIndex]![columnIndex]!;
					}
				}
			};
			const readRenderedWidths = (): string[] =>
				Array.from(
					table.querySelectorAll("colgroup[data-beautiful-generated='true'] col"),
				).map((col) => (col as HTMLTableColElement).style.width);
			const expectWidths = (widths: string[]): void => {
				expect(
					controller.settings.tableStylesById[selection.stableId]?.columnWidths,
				).toEqual(widths);
				expect(readRenderedWidths()).toEqual(widths);
			};

			setSource(editedSource);
			setTableRows(
				["Product Description", "Qty"],
				[
					["Edited long product description for width identity", "2"],
					["Another long description cell", "5"],
				],
			);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			expect(getSource()).toBe(editedSource);
			expectWidths(["320px", "80px"]);

			setTableRows(
				["Qty", "Product Description"],
				[
					["2", "Edited long product description for width identity"],
					["5", "Another long description cell"],
				],
			);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			expect(getSource()).toBe(swappedSource);
			expectWidths(["80px", "320px"]);
		});

		it("moves reset-like Notes and Priority widths immediately after a native swap", async () => {
			const initialSource = [
				"# Project",
				"",
				"| Item             | Status      | Notes                                                                                                                                                                             | Priority |",
				"| :--------------- | :---------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------- |",
				"| Requirements     | Completed   | Signed off by stakeholders on Apr 15; Product VP, Engineering Director, and QA Lead all approved. Business requirements doc v2.3 finalized. Legal review completed for compliance | High     |",
				"| Technical Design | In Progress | Architecture review scheduled for next week                                                                                                                                       | High     |",
				"| Development      | Not Started | Waiting for design approval                                                                                                                                                       | Medium   |",
				"| Testing          | Not Started | Will start after dev completes                                                                                                                                                    | Low      |",
				"",
				"tail",
			].join("\n");
			const swappedSource = [
				"# Project",
				"",
				"| Item | Status | Priority | Notes |",
				"| :--------------- | :---------- | :------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |",
				"| Requirements | Completed | High | Signed off by stakeholders on Apr 15; Product VP, Engineering Director, and QA Lead all approved. Business requirements doc v2.3 finalized. Legal review completed for compliance |",
				"| Technical Design | In Progress | High | Architecture review scheduled for next week |",
				"| Development | Not Started | Medium | Waiting for design approval |",
				"| Testing | Not Started | Low | Will start after dev completes |",
				"",
				"tail",
			].join("\n");
			const {controller, file, getSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					initialSource,
				);
			await controller.loadSettings();

			const table = createTableFromRows(
				["Item", "Status", "Notes", "Priority"],
				[
					[
						"Requirements",
						"Completed",
						"Signed off by stakeholders on Apr 15; Product VP, Engineering Director, and QA Lead all approved. Business requirements doc v2.3 finalized. Legal review completed for compliance",
						"High",
					],
					[
						"Technical Design",
						"In Progress",
						"Architecture review scheduled for next week",
						"High",
					],
					["Development", "Not Started", "Waiting for design approval", "Medium"],
					["Testing", "Not Started", "Will start after dev completes", "Low"],
				],
			);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 4, table);
			const interactiveOwner = {
				register: () => undefined,
				registerDomEvent: (
					element: HTMLElement,
					type: string,
					callback: EventListener,
					options?: AddEventListenerOptions,
				) => {
					element.addEventListener(type, callback, options);
				},
			} as unknown as Component;
			controller.bindTableElement(interactiveOwner, table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			await controller.updateColumnWidth(selection.stableId, 0, "150");
			await controller.updateColumnWidth(selection.stableId, 1, "120");
			await controller.updateColumnWidth(selection.stableId, 2, "321");
			await controller.updateColumnWidth(selection.stableId, 3, "130");

			const setRows = (headers: string[], rows: string[][]): void => {
				for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
					table.tHead!.rows[0]!.cells[columnIndex]!.textContent = headers[columnIndex]!;
				}
				for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
					for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
						table.tBodies[0]!.rows[rowIndex]!.cells[columnIndex]!.textContent =
							rows[rowIndex]![columnIndex]!;
					}
				}
			};
			const readRenderedWidths = (): string[] =>
				Array.from(
					table.querySelectorAll("colgroup[data-beautiful-generated='true'] col"),
				).map((col) => (col as HTMLTableColElement).style.width);

			setRows(
				["Item", "Status", "Priority", "Notes"],
				[
					[
						"Requirements",
						"Completed",
						"High",
						"Signed off by stakeholders on Apr 15; Product VP, Engineering Director, and QA Lead all approved. Business requirements doc v2.3 finalized. Legal review completed for compliance",
					],
					[
						"Technical Design",
						"In Progress",
						"High",
						"Architecture review scheduled for next week",
					],
					["Development", "Not Started", "Medium", "Waiting for design approval"],
					["Testing", "Not Started", "Low", "Will start after dev completes"],
				],
			);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			expect(getSource()).toBe(swappedSource);
			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths,
			).toEqual(["150px", "120px", "130px", "321px"]);
			expect(readRenderedWidths()).toEqual(["150px", "120px", "130px", "321px"]);
		});

		it("remaps Notes and Priority widths when native drag duplicates header textContent", async () => {
			const initialSource = [
				"# Project",
				"",
				"| Item             | Status      | Notes                                                                                                                                                                             | Priority |",
				"| :--------------- | :---------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------- |",
				"| Requirements     | Completed   | Signed off by stakeholders on Apr 15; Product VP, Engineering Director, and QA Lead all approved. Business requirements doc v2.3 finalized. Legal review completed for compliance | High     |",
				"| Technical Design | In Progress | Architecture review scheduled for next week                                                                                                                                       | High     |",
				"| Development      | Not Started | Waiting for design approval                                                                                                                                                       | Medium   |",
				"| Testing          | Not Started | Will start after dev completes                                                                                                                                                    | Low      |",
				"",
				"tail",
			].join("\n");
			const swappedSource = [
				"# Project",
				"",
				"| Item | Status | Priority | Notes |",
				"| :--------------- | :---------- | :------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |",
				"| Requirements | Completed | High | Signed off by stakeholders on Apr 15; Product VP, Engineering Director, and QA Lead all approved. Business requirements doc v2.3 finalized. Legal review completed for compliance |",
				"| Technical Design | In Progress | High | Architecture review scheduled for next week |",
				"| Development | Not Started | Medium | Waiting for design approval |",
				"| Testing | Not Started | Low | Will start after dev completes |",
				"",
				"tail",
			].join("\n");
			const {controller, file, getSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					initialSource,
				);
			await controller.loadSettings();

			const table = createTableFromRows(
				["Item", "Status", "Notes", "Priority"],
				[
					[
						"Requirements",
						"Completed",
						"Signed off by stakeholders on Apr 15; Product VP, Engineering Director, and QA Lead all approved. Business requirements doc v2.3 finalized. Legal review completed for compliance",
						"High",
					],
					[
						"Technical Design",
						"In Progress",
						"Architecture review scheduled for next week",
						"High",
					],
					["Development", "Not Started", "Waiting for design approval", "Medium"],
					["Testing", "Not Started", "Will start after dev completes", "Low"],
				],
			);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 4, table);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			await controller.updateColumnWidth(selection.stableId, 0, "150");
			await controller.updateColumnWidth(selection.stableId, 1, "120");
			await controller.updateColumnWidth(selection.stableId, 2, "321");
			await controller.updateColumnWidth(selection.stableId, 3, "130");

			const setRowsWithVisibleHeaders = (
				headerTextContent: string[],
				visibleHeaders: string[],
				rows: string[][],
			): void => {
				for (let columnIndex = 0; columnIndex < headerTextContent.length; columnIndex += 1) {
					const headerCell = table.tHead!.rows[0]!.cells[columnIndex]!;
					headerCell.textContent = headerTextContent[columnIndex]!;
					setVisibleText(headerCell, visibleHeaders[columnIndex]!);
				}
				for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
					for (let columnIndex = 0; columnIndex < headerTextContent.length; columnIndex += 1) {
						table.tBodies[0]!.rows[rowIndex]!.cells[columnIndex]!.textContent =
							rows[rowIndex]![columnIndex]!;
					}
				}
			};
			const readRenderedWidths = (): string[] =>
				Array.from(
					table.querySelectorAll("colgroup[data-beautiful-generated='true'] col"),
				).map((col) => (col as HTMLTableColElement).style.width);

			setRowsWithVisibleHeaders(
				["Item", "Status", "PriorityPriority", "NotesNotes"],
				["Item", "Status", "Priority", "Notes"],
				[
					[
						"Requirements",
						"Completed",
						"High",
						"Signed off by stakeholders on Apr 15; Product VP, Engineering Director, and QA Lead all approved. Business requirements doc v2.3 finalized. Legal review completed for compliance",
					],
					[
						"Technical Design",
						"In Progress",
						"High",
						"Architecture review scheduled for next week",
					],
					["Development", "Not Started", "Medium", "Waiting for design approval"],
					["Testing", "Not Started", "Low", "Will start after dev completes"],
				],
			);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			expect(getSource()).toBe(swappedSource);
			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths,
			).toEqual(["150px", "120px", "130px", "321px"]);
			expect(readRenderedWidths()).toEqual(["150px", "120px", "130px", "321px"]);
		});

		it("remaps Notes and Priority widths after a source-matched partial native swap settles", async () => {
			const initialSource = [
				"# Project",
				"",
				"| Item             | Status      | Notes                                                                                                                                                                             | Priority |",
				"| :--------------- | :---------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------- |",
				"| Requirements     | Completed   | Signed off by stakeholders on Apr 15; Product VP, Engineering Director, and QA Lead all approved. Business requirements doc v2.3 finalized. Legal review completed for compliance | High     |",
				"| Technical Design | In Progress | Architecture review scheduled for next week                                                                                                                                       | High     |",
				"| Development      | Not Started | Waiting for design approval                                                                                                                                                       | Medium   |",
				"| Testing          | Not Started | Will start after dev completes                                                                                                                                                    | Low      |",
				"",
				"tail",
			].join("\n");
			const partialSwapSource = [
				"# Project",
				"",
				"| Item             | Status      | Priority                                                                                                                                                                          | Notes    |",
				"| :--------------- | :---------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------- |",
				"| Requirements     | Completed   | Signed off by stakeholders on Apr 15; Product VP, Engineering Director, and QA Lead all approved. Business requirements doc v2.3 finalized. Legal review completed for compliance | High     |",
				"| Technical Design | In Progress | Architecture review scheduled for next week                                                                                                                                       | High     |",
				"| Development      | Not Started | Waiting for design approval                                                                                                                                                       | Medium   |",
				"| Testing          | Not Started | Will start after dev completes                                                                                                                                                    | Low      |",
				"",
				"tail",
			].join("\n");
			const swappedSource = [
				"# Project",
				"",
				"| Item             | Status      | Priority | Notes                                                                                                                                                                             |",
				"| :--------------- | :---------- | :------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |",
				"| Requirements     | Completed   | High     | Signed off by stakeholders on Apr 15; Product VP, Engineering Director, and QA Lead all approved. Business requirements doc v2.3 finalized. Legal review completed for compliance |",
				"| Technical Design | In Progress | High     | Architecture review scheduled for next week                                                                                                                                       |",
				"| Development      | Not Started | Medium   | Waiting for design approval                                                                                                                                                       |",
				"| Testing          | Not Started | Low      | Will start after dev completes                                                                                                                                                    |",
				"",
				"tail",
			].join("\n");
			const {controller, file, getSource, setSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					initialSource,
				);
			await controller.loadSettings();

			const table = createTableFromRows(
				["Item", "Status", "Notes", "Priority"],
				[
					[
						"Requirements",
						"Completed",
						"Signed off by stakeholders on Apr 15; Product VP, Engineering Director, and QA Lead all approved. Business requirements doc v2.3 finalized. Legal review completed for compliance",
						"High",
					],
					[
						"Technical Design",
						"In Progress",
						"Architecture review scheduled for next week",
						"High",
					],
					["Development", "Not Started", "Waiting for design approval", "Medium"],
					["Testing", "Not Started", "Will start after dev completes", "Low"],
				],
			);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 4, table);
			const interactiveOwner = {
				register: () => undefined,
				registerDomEvent: (
					element: HTMLElement,
					type: string,
					callback: EventListener,
					options?: AddEventListenerOptions,
				) => {
					element.addEventListener(type, callback, options);
				},
			} as unknown as Component;
			controller.bindTableElement(interactiveOwner, table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			await controller.updateColumnWidth(selection.stableId, 0, "150");
			await controller.updateColumnWidth(selection.stableId, 1, "120");
			await controller.updateColumnWidth(selection.stableId, 2, "321");
			await controller.updateColumnWidth(selection.stableId, 3, "130");

			const setRows = (headers: string[], rows: string[][]): void => {
				for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
					table.tHead!.rows[0]!.cells[columnIndex]!.textContent = headers[columnIndex]!;
				}
				for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
					for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
						table.tBodies[0]!.rows[rowIndex]!.cells[columnIndex]!.textContent =
							rows[rowIndex]![columnIndex]!;
					}
				}
			};
			const readRenderedWidths = (): string[] =>
				Array.from(
					table.querySelectorAll("colgroup[data-beautiful-generated='true'] col"),
				).map((col) => (col as HTMLTableColElement).style.width);

			setSource(partialSwapSource);
			setRows(
				["Item", "Status", "Priority", "Notes"],
				[
					[
						"Requirements",
						"Completed",
						"Signed off by stakeholders on Apr 15; Product VP, Engineering Director, and QA Lead all approved. Business requirements doc v2.3 finalized. Legal review completed for compliance",
						"High",
					],
					[
						"Technical Design",
						"In Progress",
						"Architecture review scheduled for next week",
						"High",
					],
					["Development", "Not Started", "Waiting for design approval", "Medium"],
					["Testing", "Not Started", "Will start after dev completes", "Low"],
				],
			);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			expect(getSource()).toBe(partialSwapSource);
			expect(readRenderedWidths()).toEqual(["150px", "120px", "321px", "130px"]);

			setSource(swappedSource);
			setRows(
				["Item", "Status", "Priority", "Notes"],
				[
					[
						"Requirements",
						"Completed",
						"High",
						"Signed off by stakeholders on Apr 15; Product VP, Engineering Director, and QA Lead all approved. Business requirements doc v2.3 finalized. Legal review completed for compliance",
					],
					[
						"Technical Design",
						"In Progress",
						"High",
						"Architecture review scheduled for next week",
					],
					["Development", "Not Started", "Medium", "Waiting for design approval"],
					["Testing", "Not Started", "Low", "Will start after dev completes"],
				],
			);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			expect(getSource()).toBe(swappedSource);
			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths,
			).toEqual(["150px", "120px", "130px", "321px"]);
			expect(readRenderedWidths()).toEqual(["150px", "120px", "130px", "321px"]);
		});

		it("refreshes Notes and Priority widths after pointerup when no bind follows native swap", async () => {
			const initialSource = [
				"# Project",
				"",
				"| Item             | Status      | Notes                                                                                                                                                                             | Priority |",
				"| :--------------- | :---------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------- |",
				"| Requirements     | Completed   | Signed off by stakeholders on Apr 15; Product VP, Engineering Director, and QA Lead all approved. Business requirements doc v2.3 finalized. Legal review completed for compliance | High     |",
				"| Technical Design | In Progress | Architecture review scheduled for next week                                                                                                                                       | High     |",
				"| Development      | Not Started | Waiting for design approval                                                                                                                                                       | Medium   |",
				"| Testing          | Not Started | Will start after dev completes                                                                                                                                                    | Low      |",
				"",
				"tail",
			].join("\n");
			const swappedSource = [
				"# Project",
				"",
				"| Item | Status | Priority | Notes |",
				"| :--------------- | :---------- | :------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |",
				"| Requirements | Completed | High | Signed off by stakeholders on Apr 15; Product VP, Engineering Director, and QA Lead all approved. Business requirements doc v2.3 finalized. Legal review completed for compliance |",
				"| Technical Design | In Progress | High | Architecture review scheduled for next week |",
				"| Development | Not Started | Medium | Waiting for design approval |",
				"| Testing | Not Started | Low | Will start after dev completes |",
				"",
				"tail",
			].join("\n");
			const {controller, file, setSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					initialSource,
				);
			await controller.loadSettings();

			const table = createTableFromRows(
				["Item", "Status", "Notes", "Priority"],
				[
					[
						"Requirements",
						"Completed",
						"Signed off by stakeholders on Apr 15; Product VP, Engineering Director, and QA Lead all approved. Business requirements doc v2.3 finalized. Legal review completed for compliance",
						"High",
					],
					[
						"Technical Design",
						"In Progress",
						"Architecture review scheduled for next week",
						"High",
					],
					["Development", "Not Started", "Waiting for design approval", "Medium"],
					["Testing", "Not Started", "Will start after dev completes", "Low"],
				],
			);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 4, table);
			const interactiveOwner = {
				register: () => undefined,
				registerDomEvent: (
					element: HTMLElement,
					type: string,
					callback: EventListener,
					options?: AddEventListenerOptions,
				) => {
					element.addEventListener(type, callback, options);
				},
			} as unknown as Component;
			controller.bindTableElement(interactiveOwner, table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			await controller.updateColumnWidth(selection.stableId, 0, "150");
			await controller.updateColumnWidth(selection.stableId, 1, "120");
			await controller.updateColumnWidth(selection.stableId, 2, "321");
			await controller.updateColumnWidth(selection.stableId, 3, "130");

			const setRows = (headers: string[], rows: string[][]): void => {
				for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
					table.tHead!.rows[0]!.cells[columnIndex]!.textContent = headers[columnIndex]!;
				}
				for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
					for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
						table.tBodies[0]!.rows[rowIndex]!.cells[columnIndex]!.textContent =
							rows[rowIndex]![columnIndex]!;
					}
				}
			};
			const readRenderedWidths = (): string[] =>
				Array.from(
					table.querySelectorAll("colgroup[data-beautiful-generated='true'] col"),
				).map((col) => (col as HTMLTableColElement).style.width);

			setSource(swappedSource);
			setRows(
				["Item", "Status", "Priority", "Notes"],
				[
					[
						"Requirements",
						"Completed",
						"High",
						"Signed off by stakeholders on Apr 15; Product VP, Engineering Director, and QA Lead all approved. Business requirements doc v2.3 finalized. Legal review completed for compliance",
					],
					[
						"Technical Design",
						"In Progress",
						"High",
						"Architecture review scheduled for next week",
					],
					["Development", "Not Started", "Medium", "Waiting for design approval"],
					["Testing", "Not Started", "Low", "Will start after dev completes"],
				],
			);

			expect(readRenderedWidths()).toEqual(["150px", "120px", "321px", "130px"]);

			table.dispatchEvent(new Event("pointerup", {bubbles: true}));

			expect(readRenderedWidths()).toEqual(["150px", "120px", "130px", "321px"]);
		});

		it("exits native table selection when source already matches the reordered DOM", async () => {
			const consoleDebug = vi
				.spyOn(console, "debug")
				.mockImplementation(() => undefined);
			const oldSource = [
				"# Staff",
				"",
				"| H1 | H2 | H3 |",
				"| --- | --- | --- |",
				"| R1 | R2 | R3 |",
				"",
				"tail",
			].join("\n");
			const nextSource = [
				"# Staff",
				"",
				"| H2 | H1 | H3 |",
				"| --- | --- | --- |",
				"| R2 | R1 | R3 |",
				"",
				"tail",
			].join("\n");
			const {
				controller,
				file,
				focus,
				replaceRange,
				setCursor,
				setSource,
				transaction,
			} = createColumnMoveControllerWithSourceEditor(
				"Beautiful Table.md",
				oldSource,
			);
			await controller.loadSettings();
			controller.settings.enableDebugLogging = true;

			const table = createTable(3);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 3, table);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			controller.settings.tableStylesById[selection.stableId] = {
				...DEFAULT_TABLE_STYLE,
				columnWidths: ["100px", "200px", "300px"],
			};
			table.tHead!.rows[0]!.cells[0]!.textContent = "H2";
			table.tHead!.rows[0]!.cells[1]!.textContent = "H1";
			table.tBodies[0]!.rows[0]!.cells[0]!.textContent = "R2";
			table.tBodies[0]!.rows[0]!.cells[1]!.textContent = "R1";
			setSource(nextSource);

			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			expect(transaction).not.toHaveBeenCalled();
			expect(replaceRange).not.toHaveBeenCalled();
			expect(setCursor).toHaveBeenCalledWith({line: 5, ch: 0});
			expect(focus).toHaveBeenCalled();
			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths,
			).toEqual(["200px", "100px", "300px"]);
			const debugEvents = parseBeautifulTableDebugEvents(consoleDebug);
			expectDebugEventsInOrder(debugEvents, [
				"bind:column-order-change",
				"column-order:apply-start",
				"native-commit:source-already-matches",
				"style-remap:apply",
				"style-remap:applied",
				"column-order:apply-end",
				"bind:end",
			]);
			expect(
				debugEvents.find((entry) => entry.event === "style-remap:applied")
					?.widthsAfter,
			).toEqual(["200px", "100px", "300px"]);
		});

		it("routes undo to the editor after five native swaps without blur", async () => {
			const headers = [
				"Sample ID",
				"浓度 (ng/μl)",
				"RNA 加样量 (μl)",
				"无酶水 (μl)",
				"5X RT Mix (μl)",
				"gDNA Clean Mix (μl)",
				"总体积 (μl)",
			];
			const rows = [
				["0H-1", "156.6", "6.4", "7.6", "4.0", "2.0", "20.0"],
				["0H-2", "150.9", "6.6", "7.4", "4.0", "2.0", "20.0"],
				["1H-1", "179.4", "5.6", "8.4", "4.0", "2.0", "20.0"],
				["1H-2", "153.6", "6.5", "7.5", "4.0", "2.0", "20.0"],
				["4H-1", "193.4", "5.2", "8.8", "4.0", "2.0", "20.0"],
				["4H-2", "154.3", "6.5", "7.5", "4.0", "2.0", "20.0"],
			];
			const toMarkdownTable = (order: number[]): string => [
				`| ${order.map((index) => headers[index]).join(" | ")} |`,
				`| ${order.map(() => "---").join(" | ")} |`,
				...rows.map((row) =>
					`| ${order.map((index) => row[index]).join(" | ")} |`,
				),
			].join("\n");
			const toSource = (order: number[]): string => [
				"# RNA RT setup",
				"",
				toMarkdownTable(order),
				"",
				"tail",
			].join("\n");
			const initialOrder = headers.map((_, index) => index);
			const initialSource = toSource(initialOrder);
			const {
				controller,
				file,
				getSource,
				setSource,
			} = createColumnMoveControllerWithSourceEditor(
				"Beautiful Table.md",
				initialSource,
			);
			await controller.loadSettings();

			const {widget, table} = createWidgetTable(headers.length);
			document.body.append(widget);
			const body = table.tBodies[0]!;
			while (body.rows.length < rows.length) {
				body.insertRow();
			}
			const selection = controller.createTableSelection(
				file.path,
				0,
				2,
				headers.length,
				table,
			);
			const history: string[] = [];
			const setDomOrder = (order: number[]): void => {
				for (let columnIndex = 0; columnIndex < order.length; columnIndex += 1) {
					const sourceColumnIndex = order[columnIndex]!;
					table.tHead!.rows[0]!.cells[columnIndex]!.textContent =
						headers[sourceColumnIndex]!;
				}
				for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
					const row = body.rows[rowIndex]!;
					while (row.cells.length < headers.length) {
						row.insertCell();
					}
					for (let columnIndex = 0; columnIndex < order.length; columnIndex += 1) {
						row.cells[columnIndex]!.textContent =
							rows[rowIndex]![order[columnIndex]!]!;
					}
				}
			};
			const markNativeSelectionActive = (): void => {
				widget.addClass("is-selected", "mod-dragging");
				table.tHead!.rows[0]!.cells[0]!.addClass(
					"mod-active-col-handle",
					"is-selected",
				);
				const range = document.createRange();
				range.selectNodeContents(widget);
				window.getSelection()?.removeAllRanges();
				window.getSelection()?.addRange(range);
			};
			const isNativeSelectionActive = (): boolean => {
				const domSelection = window.getSelection();
				const selectionInsideWidget =
					(domSelection?.anchorNode !== null &&
						widget.contains(domSelection?.anchorNode ?? null)) ||
					(domSelection?.focusNode !== null &&
						widget.contains(domSelection?.focusNode ?? null));
				return (
					widget.classList.contains("is-selected") ||
					widget.classList.contains("mod-dragging") ||
					table.querySelector(
						".mod-active-col-handle, .mod-active-row-handle, .is-selected, .mod-dragging",
					) !== null ||
					selectionInsideWidget
				);
			};
			const simulateUndoShortcut = (): "consumed-by-native-table" | "editor-undo" => {
				if (isNativeSelectionActive()) {
					return "consumed-by-native-table";
				}
				const previousSource = history.pop();
				if (previousSource !== undefined) {
					setSource(previousSource);
				}
				return "editor-undo";
			};
			const rebindAfterNativeSwap = (order: number[]): void => {
				markNativeSelectionActive();
				setDomOrder(order);
				history.push(getSource());
				setSource(toSource(order));
				controller.bindTableElement(createOwner(), table, {
					...selection,
					element: table,
					mode: "live-preview",
				});
			};
			const swapPositions = (order: number[], left: number, right: number): number[] => {
				const nextOrder = [...order];
				[nextOrder[left], nextOrder[right]] = [nextOrder[right]!, nextOrder[left]!];
				return nextOrder;
			};

			setDomOrder(initialOrder);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			await controller.selectTable(selection, {focusSidebar: false});
			controller.settings.tableStylesById[selection.stableId] = {
				...DEFAULT_TABLE_STYLE,
				columnWidths: [
					"120px",
					"130px",
					"140px",
					"150px",
					"160px",
					"170px",
					"180px",
				],
			};

			let currentOrder = initialOrder;
			for (const [left, right] of [
				[1, 2],
				[4, 5],
				[2, 3],
				[5, 6],
				[0, 1],
			] as Array<[number, number]>) {
				currentOrder = swapPositions(currentOrder, left, right);
				rebindAfterNativeSwap(currentOrder);
				await waitForAnimationFrame();
			}

			const sourceBeforeUndo = getSource();
			const expectedPreviousSource = history[history.length - 1];
			const undoResult = simulateUndoShortcut();

			expect(sourceBeforeUndo).toBe(toSource(currentOrder));
			expect(undoResult).toBe("editor-undo");
			expect(getSource()).toBe(expectedPreviousSource);
			expect(isNativeSelectionActive()).toBe(false);
		});

		it("keeps column widths stable across two native swaps and two undos", async () => {
			const initialSource = [
				"# Staff",
				"",
				"| H1 | H2 | H3 |",
				"| --- | --- | --- |",
				"| R1 | R2 | R3 |",
				"",
				"tail",
			].join("\n");
			const firstSwapSource = [
				"# Staff",
				"",
				"| H2 | H1 | H3 |",
				"| --- | --- | --- |",
				"| R2 | R1 | R3 |",
				"",
				"tail",
			].join("\n");
			const secondSwapSource = [
				"# Staff",
				"",
				"| H2 | H3 | H1 |",
				"| --- | --- | --- |",
				"| R2 | R3 | R1 |",
				"",
				"tail",
			].join("\n");
			const {controller, file, setSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					initialSource,
				);
			await controller.loadSettings();

			const table = createTable(3);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 3, table);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			controller.settings.tableStylesById[selection.stableId] = {
				...DEFAULT_TABLE_STYLE,
				columnWidths: ["100px", "200px", "300px"],
			};

			const setDomColumns = (headers: string[], values: string[]): void => {
				for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
					table.tHead!.rows[0]!.cells[columnIndex]!.textContent = headers[columnIndex]!;
					table.tBodies[0]!.rows[0]!.cells[columnIndex]!.textContent = values[columnIndex]!;
				}
			};
			const rebind = (): void => {
				controller.bindTableElement(createOwner(), table, {
					...selection,
					element: table,
					mode: "live-preview",
				});
			};

			setDomColumns(["H2", "H1", "H3"], ["R2", "R1", "R3"]);
			setSource(firstSwapSource);
			rebind();
			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths,
			).toEqual(["200px", "100px", "300px"]);

			setDomColumns(["H2", "H3", "H1"], ["R2", "R3", "R1"]);
			setSource(secondSwapSource);
			rebind();
			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths,
			).toEqual(["200px", "300px", "100px"]);

			setDomColumns(["H2", "H1", "H3"], ["R2", "R1", "R3"]);
			setSource(firstSwapSource);
			rebind();
			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths,
			).toEqual(["200px", "100px", "300px"]);

			setDomColumns(["H1", "H2", "H3"], ["R1", "R2", "R3"]);
			setSource(initialSource);
			rebind();
			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths,
			).toEqual(["100px", "200px", "300px"]);
		});

		it("keeps stable identity and widths when undo rebuilds table widgets", async () => {
			const {controller, file, setSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					[
						"# Staff",
						"",
						"| H1 | H2 | H3 |",
						"| --- | --- | --- |",
						"| R1 | R2 | R3 |",
						"",
						"tail",
					].join("\n"),
				);
			await controller.loadSettings();

			let table = createTableFromColumns(["H1", "H2", "H3"], ["R1", "R2", "R3"]);
			document.body.append(table);
			const initialSelection = controller.createTableSelection(
				file.path,
				0,
				2,
				3,
				table,
			);
			controller.bindTableElement(createOwner(), table, {
				...initialSelection,
				element: table,
				mode: "live-preview",
			});
			controller.settings.tableStylesById[initialSelection.stableId] = {
				...DEFAULT_TABLE_STYLE,
				columnWidths: ["100px", "200px", "300px"],
			};

			const rebindNewTable = (
				headers: string[],
				values: string[],
				source: string,
			): void => {
				table.remove();
				table = createTableFromColumns(headers, values);
				document.body.append(table);
				setSource(source);
				const selection = controller.createTableSelection(
					file.path,
					0,
					2,
					3,
					table,
				);
				expect(selection.stableId).toBe(initialSelection.stableId);
				controller.bindTableElement(createOwner(), table, {
					...selection,
					element: table,
					mode: "live-preview",
				});
			};

			rebindNewTable(
				["H2", "H1", "H3"],
				["R2", "R1", "R3"],
				[
					"# Staff",
					"",
					"| H2 | H1 | H3 |",
					"| --- | --- | --- |",
					"| R2 | R1 | R3 |",
					"",
					"tail",
				].join("\n"),
			);
			expect(
				controller.settings.tableStylesById[initialSelection.stableId]?.columnWidths,
			).toEqual(["200px", "100px", "300px"]);

			rebindNewTable(
				["H2", "H3", "H1"],
				["R2", "R3", "R1"],
				[
					"# Staff",
					"",
					"| H2 | H3 | H1 |",
					"| --- | --- | --- |",
					"| R2 | R3 | R1 |",
					"",
					"tail",
				].join("\n"),
			);
			expect(
				controller.settings.tableStylesById[initialSelection.stableId]?.columnWidths,
			).toEqual(["200px", "300px", "100px"]);

			rebindNewTable(
				["H2", "H1", "H3"],
				["R2", "R1", "R3"],
				[
					"# Staff",
					"",
					"| H2 | H1 | H3 |",
					"| --- | --- | --- |",
					"| R2 | R1 | R3 |",
					"",
					"tail",
				].join("\n"),
			);
			expect(
				controller.settings.tableStylesById[initialSelection.stableId]?.columnWidths,
			).toEqual(["200px", "100px", "300px"]);

			rebindNewTable(
				["H1", "H2", "H3"],
				["R1", "R2", "R3"],
				[
					"# Staff",
					"",
					"| H1 | H2 | H3 |",
					"| --- | --- | --- |",
					"| R1 | R2 | R3 |",
					"",
					"tail",
				].join("\n"),
			);
			expect(
				controller.settings.tableStylesById[initialSelection.stableId]?.columnWidths,
			).toEqual(["100px", "200px", "300px"]);
		});

		it("keeps widths stable when the same two columns are swapped twice then undone twice", async () => {
			const {controller, file, setSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					[
						"# Staff",
						"",
						"| H1 | H2 | H3 |",
						"| --- | --- | --- |",
						"| R1 | R2 | R3 |",
						"",
						"tail",
					].join("\n"),
				);
			await controller.loadSettings();

			const table = createTableFromColumns(["H1", "H2", "H3"], ["R1", "R2", "R3"]);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 3, table);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			controller.settings.tableStylesById[selection.stableId] = {
				...DEFAULT_TABLE_STYLE,
				columnWidths: ["100px", "200px", "300px"],
			};

			const setDomColumns = (headers: string[], values: string[]): void => {
				for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
					table.tHead!.rows[0]!.cells[columnIndex]!.textContent = headers[columnIndex]!;
					table.tBodies[0]!.rows[0]!.cells[columnIndex]!.textContent = values[columnIndex]!;
				}
			};
			const rebind = (source: string): void => {
				setSource(source);
				controller.bindTableElement(createOwner(), table, {
					...selection,
					element: table,
					mode: "live-preview",
				});
			};
			const initialSource = [
				"# Staff",
				"",
				"| H1 | H2 | H3 |",
				"| --- | --- | --- |",
				"| R1 | R2 | R3 |",
				"",
				"tail",
			].join("\n");
			const swappedSource = [
				"# Staff",
				"",
				"| H2 | H1 | H3 |",
				"| --- | --- | --- |",
				"| R2 | R1 | R3 |",
				"",
				"tail",
			].join("\n");

			setDomColumns(["H2", "H1", "H3"], ["R2", "R1", "R3"]);
			rebind(swappedSource);
			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths,
			).toEqual(["200px", "100px", "300px"]);

			setDomColumns(["H1", "H2", "H3"], ["R1", "R2", "R3"]);
			rebind(initialSource);
			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths,
			).toEqual(["100px", "200px", "300px"]);

			setDomColumns(["H2", "H1", "H3"], ["R2", "R1", "R3"]);
			rebind(swappedSource);
			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths,
			).toEqual(["200px", "100px", "300px"]);

			setDomColumns(["H1", "H2", "H3"], ["R1", "R2", "R3"]);
			rebind(initialSource);
			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths,
			).toEqual(["100px", "200px", "300px"]);
		});

		it("keeps styles synchronized across three native swaps and three undos", async () => {
			const sources = [
				[
					"# Staff",
					"",
					"| H1 | H2 | H3 |",
					"| --- | --- | --- |",
					"| R1 | R2 | R3 |",
					"",
					"tail",
				].join("\n"),
				[
					"# Staff",
					"",
					"| H2 | H1 | H3 |",
					"| --- | --- | --- |",
					"| R2 | R1 | R3 |",
					"",
					"tail",
				].join("\n"),
				[
					"# Staff",
					"",
					"| H2 | H3 | H1 |",
					"| --- | --- | --- |",
					"| R2 | R3 | R1 |",
					"",
					"tail",
				].join("\n"),
				[
					"# Staff",
					"",
					"| H3 | H2 | H1 |",
					"| --- | --- | --- |",
					"| R3 | R2 | R1 |",
					"",
					"tail",
				].join("\n"),
			];
			const {controller, file, setSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					sources[0]!,
				);
			await controller.loadSettings();

			const table = createTableFromColumns(["H1", "H2", "H3"], ["R1", "R2", "R3"]);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 3, table);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			controller.settings.tableStylesById[selection.stableId] = {
				...DEFAULT_TABLE_STYLE,
				columnAlignments: [
					{horizontal: "left", vertical: "top"},
					{horizontal: "center", vertical: "middle"},
					{horizontal: "right", vertical: "bottom"},
				],
				columnWidths: ["100px", "200px", "300px"],
			};

			const setDomColumns = (headers: string[], values: string[]): void => {
				for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
					table.tHead!.rows[0]!.cells[columnIndex]!.textContent = headers[columnIndex]!;
					table.tBodies[0]!.rows[0]!.cells[columnIndex]!.textContent = values[columnIndex]!;
				}
			};
			const rebind = (source: string): void => {
				setSource(source);
				controller.bindTableElement(createOwner(), table, {
					...selection,
					element: table,
					mode: "live-preview",
				});
			};
			const expectStyle = (
				widths: string[],
				horizontalAlignments: Array<"left" | "center" | "right">,
			): void => {
				const style = controller.settings.tableStylesById[selection.stableId];
				expect(style?.columnWidths).toEqual(widths);
				expect(
					style?.columnAlignments.map((alignment) => alignment.horizontal),
				).toEqual(horizontalAlignments);
			};

			setDomColumns(["H2", "H1", "H3"], ["R2", "R1", "R3"]);
			rebind(sources[1]!);
			expectStyle(["200px", "100px", "300px"], ["center", "left", "right"]);

			setDomColumns(["H2", "H3", "H1"], ["R2", "R3", "R1"]);
			rebind(sources[2]!);
			expectStyle(["200px", "300px", "100px"], ["center", "right", "left"]);

			setDomColumns(["H3", "H2", "H1"], ["R3", "R2", "R1"]);
			rebind(sources[3]!);
			expectStyle(["300px", "200px", "100px"], ["right", "center", "left"]);

			setDomColumns(["H2", "H3", "H1"], ["R2", "R3", "R1"]);
			rebind(sources[2]!);
			expectStyle(["200px", "300px", "100px"], ["center", "right", "left"]);

			setDomColumns(["H2", "H1", "H3"], ["R2", "R1", "R3"]);
			rebind(sources[1]!);
			expectStyle(["200px", "100px", "300px"], ["center", "left", "right"]);

			setDomColumns(["H1", "H2", "H3"], ["R1", "R2", "R3"]);
			rebind(sources[0]!);
			expectStyle(["100px", "200px", "300px"], ["left", "center", "right"]);
		});

		it("reconciles styles when continuous undo skips intermediate column rebinds", async () => {
			const sources = [
				[
					"# Staff",
					"",
					"| H1 | H2 | H3 |",
					"| --- | --- | --- |",
					"| R1 | R2 | R3 |",
					"",
					"tail",
				].join("\n"),
				[
					"# Staff",
					"",
					"| H2 | H1 | H3 |",
					"| --- | --- | --- |",
					"| R2 | R1 | R3 |",
					"",
					"tail",
				].join("\n"),
				[
					"# Staff",
					"",
					"| H2 | H3 | H1 |",
					"| --- | --- | --- |",
					"| R2 | R3 | R1 |",
					"",
					"tail",
				].join("\n"),
				[
					"# Staff",
					"",
					"| H3 | H2 | H1 |",
					"| --- | --- | --- |",
					"| R3 | R2 | R1 |",
					"",
					"tail",
				].join("\n"),
			];
			const {controller, file, setSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					sources[0]!,
				);
			await controller.loadSettings();

			const table = createTableFromColumns(["H1", "H2", "H3"], ["R1", "R2", "R3"]);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 3, table);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			controller.settings.tableStylesById[selection.stableId] = {
				...DEFAULT_TABLE_STYLE,
				columnAlignments: [
					{horizontal: "left", vertical: "top"},
					{horizontal: "center", vertical: "middle"},
					{horizontal: "right", vertical: "bottom"},
				],
				columnWidths: ["100px", "200px", "300px"],
			};

			const setDomColumns = (headers: string[], values: string[]): void => {
				for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
					table.tHead!.rows[0]!.cells[columnIndex]!.textContent = headers[columnIndex]!;
					table.tBodies[0]!.rows[0]!.cells[columnIndex]!.textContent = values[columnIndex]!;
				}
			};
			const rebind = (source: string): void => {
				setSource(source);
				controller.bindTableElement(createOwner(), table, {
					...selection,
					element: table,
					mode: "live-preview",
				});
			};
			const expectStyle = (
				widths: string[],
				horizontalAlignments: Array<"left" | "center" | "right">,
			): void => {
				const style = controller.settings.tableStylesById[selection.stableId];
				expect(style?.columnWidths).toEqual(widths);
				expect(
					style?.columnAlignments.map((alignment) => alignment.horizontal),
				).toEqual(horizontalAlignments);
			};

			setDomColumns(["H2", "H1", "H3"], ["R2", "R1", "R3"]);
			rebind(sources[1]!);
			setDomColumns(["H2", "H3", "H1"], ["R2", "R3", "R1"]);
			rebind(sources[2]!);
			setDomColumns(["H3", "H2", "H1"], ["R3", "R2", "R1"]);
			rebind(sources[3]!);
			expectStyle(["300px", "200px", "100px"], ["right", "center", "left"]);

			const driftedStyle = controller.settings.tableStylesById[selection.stableId];
			expect(driftedStyle).toBeDefined();

			delete controller.settings.tableStylesById[selection.stableId];
			setDomColumns(["H1", "H2", "H3"], ["R1", "R2", "R3"]);
			rebind(sources[0]!);
			controller.settings.tableStylesById[selection.stableId] = driftedStyle!;
			rebind(sources[0]!);

			expectStyle(["100px", "200px", "300px"], ["left", "center", "right"]);
		});

		it("keeps visual widths remapped when DOM order changes before source order settles", async () => {
			const initialSource = [
				"# Staff",
				"",
				"| H1 | H2 | H3 |",
				"| --- | --- | --- |",
				"| R1 | R2 | R3 |",
				"",
				"tail",
			].join("\n");
			const mismatchedSource = [
				"# Staff",
				"",
				"| H3 | H1 | H2 |",
				"| --- | --- | --- |",
				"| R3 | R1 | R2 |",
				"",
				"tail",
			].join("\n");
			const {controller, file, setSource} =
				createColumnMoveControllerWithSourceEditor(
					"Beautiful Table.md",
					initialSource,
				);
			await controller.loadSettings();

			const table = createTableFromColumns(["H1", "H2", "H3"], ["R1", "R2", "R3"]);
			document.body.append(table);
			const selection = controller.createTableSelection(file.path, 0, 2, 3, table);
			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});
			controller.settings.tableStylesById[selection.stableId] = {
				...DEFAULT_TABLE_STYLE,
				columnWidths: ["100px", "200px", "300px"],
			};

			const setDomColumns = (headers: string[], values: string[]): void => {
				for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
					table.tHead!.rows[0]!.cells[columnIndex]!.textContent = headers[columnIndex]!;
					table.tBodies[0]!.rows[0]!.cells[columnIndex]!.textContent = values[columnIndex]!;
				}
			};
			const rebind = (): void => {
				controller.bindTableElement(createOwner(), table, {
					...selection,
					element: table,
					mode: "live-preview",
				});
			};

			setDomColumns(["H2", "H1", "H3"], ["R2", "R1", "R3"]);
			setSource(mismatchedSource);
			rebind();
			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths,
			).toEqual(["200px", "100px", "300px"]);

			setSource(initialSource);
			rebind();
			expect(
				controller.settings.tableStylesById[selection.stableId]?.columnWidths,
			).toEqual(["200px", "100px", "300px"]);
		});
	});

	describe("table math normalization", () => {
		it("normalizes broken math line breaks when a table binds", async () => {
			const {controller} = createController([]);
			await controller.loadSettings();

			const table = createTable(1);
			const targetCell = table.tBodies[0]?.rows[0]?.cells[0];
			targetCell!.innerHTML =
				"$$<br>\\begin{aligned}<br>a &= b \\\\<br>c &= d<br>\\end{aligned}<br>$$";

			const selection = controller.createTableSelection(
				"Beautiful Table.md",
				0,
				4,
				1,
				table,
			);

			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "reading",
			});

			expect(targetCell?.textContent).toBe(
				"$$\n\\begin{aligned}\na &= b \\cr\nc &= d\n\\end{aligned}\n$$",
			);
		});

		it("skips DOM math normalization when table math optimization is disabled", async () => {
			const host = createMathControllerHost({
				settings: {
					enableTableMathOptimization: false,
				},
			});
			const controller = new BeautifulTableController(host as never);
			await controller.loadSettings();

			const table = createTable(1);
			const targetCell = table.tBodies[0]?.rows[0]?.cells[0];
			targetCell!.innerHTML =
				"$$<br>\\begin{aligned}<br>a &= b \\\\<br>c &= d<br>\\end{aligned}<br>$$";

			const selection = controller.createTableSelection(
				"Beautiful Table.md",
				0,
				4,
				1,
				table,
			);

			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "reading",
			});

			expect(targetCell?.innerHTML).toContain("<br>");
			expect(targetCell?.textContent).toContain("\\\\");
		});

		it("rewrites table math back into the active editor source", async () => {
			const {controller, file, replaceRange, getSource} =
				createMathControllerWithSourceEditor(
					"Beautiful Table.md",
					[
					"| 公式 | 备注 |",
					"| --- | --- |",
					"| $$\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}$$ | ok |",
					"",
					"$$\\begin{aligned} x &= y \\\\ y &= z \\end{aligned}$$",
				].join("\n"),
				);
			await controller.loadSettings();

			const changed = await controller.normalizeTableMathSourceForFile(file.path);

			expect(changed).toBe(true);
			expect(replaceRange).toHaveBeenCalledTimes(1);
			expect(getSource()).toBe(
				[
					"| 公式 | 备注 |",
					"| --- | --- |",
					"| $$\\begin{aligned} a &= b \\cr c &= d \\end{aligned}$$ | ok |",
					"",
					"$$\\begin{aligned} x &= y \\\\ y &= z \\end{aligned}$$",
				].join("\n"),
			);
		});

		it("skips source normalization when table math optimization is disabled", async () => {
			const file = createFile("Beautiful Table.md");
			const source = [
				"| 公式 | 备注 |",
				"| --- | --- |",
				"| $$\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}$$ | ok |",
			].join("\n");
			const modify = vi.fn(async () => undefined);
			const controller = new BeautifulTableController(
				createMathControllerHost({
					settings: {
						enableTableMathOptimization: false,
					},
					vault: {
						getAbstractFileByPath: () => file,
						read: async () => source,
						modify,
					},
				}) as never,
			);
			await controller.loadSettings();

			const changed = await controller.normalizeTableMathSourceForFile(file.path);

			expect(changed).toBe(false);
			expect(modify).not.toHaveBeenCalled();
		});

		it("removes html br fragments from table math when rewriting editor source", async () => {
			const {controller, file, replaceRange, getSource} =
				createMathControllerWithSourceEditor(
					"Beautiful Table Demo.md",
					[
					"| A | B |",
					"| --- | --- |",
					"| $$<br>\\begin{aligned}<br>a &= b \\cr<br>c &= d<br>\\end{aligned}<br>$$ | ok |",
				].join("\n"),
				);
			await controller.loadSettings();

			const changed = await controller.normalizeTableMathSourceForFile(file.path);

			expect(changed).toBe(true);
			expect(replaceRange).toHaveBeenCalledTimes(1);
			expect(getSource()).toBe(
				[
					"| A | B |",
					"| --- | --- |",
					"| $$\\begin{aligned} a &= b \\cr c &= d \\end{aligned}$$ | ok |",
				].join("\n"),
			);
		});

		it("compacts multiline table block math back into one source line", async () => {
			const {controller, file, replaceRange, getSource} =
				createMathControllerWithSourceEditor(
					"Beautiful Table.md",
					[
					"| 公式 | 备注 |",
					"| --- | --- |",
					"| $$",
					"\\begin{aligned}",
					"a &= b \\\\",
					"c &= d",
					"\\end{aligned}",
					"$$ | ok |",
				].join("\n"),
				);
			await controller.loadSettings();

			const changed = await controller.normalizeTableMathSourceForFile(file.path);

			expect(changed).toBe(true);
			expect(replaceRange).toHaveBeenCalledTimes(1);
			expect(getSource()).toBe(
				[
					"| 公式 | 备注 |",
					"| --- | --- |",
					"| $$\\begin{aligned} a &= b \\cr c &= d \\end{aligned}$$ | ok |",
				].join("\n"),
			);
		});

		it("rewrites persisted file content through vault.modify when no source editor is active", async () => {
			const originalSource = [
				"$$\\begin{aligned}",
				"x &= y \\\\",
				"y &= z",
				"\\end{aligned}$$",
				"",
				"| A | B |",
				"| --- | --- |",
				"| $$&lt;br&gt;\\begin{aligned}&lt;br&gt;a &= b \\\\[6pt]&lt;br&gt;c &= d&lt;br&gt;\\end{aligned}&lt;br&gt;$$ | ok |",
			].join("\n");
			const {controller, file, modify} = createMathControllerWithVaultFile(
				"Beautiful Table Demo.md",
				originalSource,
			);
			await controller.loadSettings();

			const changed = await controller.normalizeTableMathSourceForFile(file.path);

			expect(changed).toBe(true);
			expect(modify).toHaveBeenCalledTimes(1);
			expect(modify).toHaveBeenCalledWith(
				file,
				[
					"$$\\begin{aligned}",
					"x &= y \\\\",
					"y &= z",
					"\\end{aligned}$$",
					"",
					"| A | B |",
					"| --- | --- |",
					"| $$\\begin{aligned} a &= b \\cr[6pt] c &= d \\end{aligned}$$ | ok |",
				].join("\n"),
			);
		});

		it("does not rewrite persisted file content when no table math normalization is needed", async () => {
			const source = [
				"$$\\begin{aligned}",
				"x &= y \\\\",
				"y &= z",
				"\\end{aligned}$$",
				"",
				"| A | B |",
				"| --- | --- |",
				"| plain | text |",
			].join("\n");
			const {controller, file, modify} = createMathControllerWithVaultFile(
				"Beautiful Table.md",
				source,
			);
			await controller.loadSettings();

			const changed = await controller.normalizeTableMathSourceForFile(file.path);

			expect(changed).toBe(false);
			expect(modify).not.toHaveBeenCalled();
		});

		it("triggers source normalization automatically when a table binds", async () => {
			const {controller} = createController([]);
			await controller.loadSettings();
			const normalizationSpy = vi
				.spyOn(controller, "normalizeTableMathSourceForFile")
				.mockResolvedValue(false);

			const table = createTable(1);
			const selection = controller.createTableSelection(
				"Beautiful Table.md",
				0,
				4,
				1,
				table,
			);

			controller.bindTableElement(createOwner(), table, {
				...selection,
				element: table,
				mode: "live-preview",
			});

			expect(normalizationSpy).toHaveBeenCalledWith("Beautiful Table.md");
		});
	});
});
