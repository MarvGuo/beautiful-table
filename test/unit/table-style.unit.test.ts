// @vitest-environment jsdom

import {readFileSync} from "node:fs";
import {beforeAll, beforeEach, describe, expect, it, vi} from "vitest";
import {
	applyTableStyle,
	clearTableStyle,
	getColumnWidthInputValue,
	normalizeColumnWidth,
	normalizeTableStyle,
} from "../../src/styles/table-style";
import {buildBestFitColumnWidths} from "../../src/styles/column-widths";

function installObsidianDomHelpers(): void {
	const elementPrototype = Element.prototype as Element & {
		addClass?: (...classNames: string[]) => void;
		removeClass?: (...classNames: string[]) => void;
		toggleClass?: (className: string, force?: boolean) => void;
		createEl?: (tagName: string, options?: {cls?: string; text?: string}) => HTMLElement;
		empty?: () => void;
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

beforeAll(() => {
	installObsidianDomHelpers();
});

beforeEach(() => {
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

describe("table-style normalization", () => {
	describe("normalization helpers", () => {
		it("normalizes pixel-based column widths", () => {
			expect(normalizeColumnWidth("120")).toBe("120px");
			expect(normalizeColumnWidth(" 120.4px ")).toBe("120px");
			expect(normalizeColumnWidth("99.6")).toBe("100px");
			expect(normalizeColumnWidth("50%")).toBe("");
			expect(normalizeColumnWidth("0")).toBe("");
			expect(normalizeColumnWidth("-12")).toBe("");
		});

		it("returns numeric input values for saved widths", () => {
			expect(getColumnWidthInputValue("120px")).toBe("120");
			expect(getColumnWidthInputValue(" 75 ")).toBe("75");
			expect(getColumnWidthInputValue("invalid")).toBe("");
		});

		it("normalizes partial table styles with defaults", () => {
			const style = normalizeTableStyle({
				borderRadius: -8,
				columnWidths: ["40", "bad", "120.4px"],
				columnAlignments: [
					{horizontal: "center", vertical: "middle"},
					{horizontal: "bogus" as never, vertical: "bottom"},
				],
			});

			expect(style.headerRow).toBe(true);
			expect(style.compact).toBe(true);
			expect(style.borderRadius).toBe(0);
			expect(style.columnWidths).toEqual(["40px", "", "120px"]);
			expect(style.columnAlignments).toEqual([
				{horizontal: "center", vertical: "middle"},
				{horizontal: null, vertical: "bottom"},
			]);
		});
	});

	describe("DOM style application", () => {
		it("applies and clears DOM styles for active tables", () => {
			// 这里验证 class、宽度和对齐数据都会完整写入并清理。
			const table = document.createElement("table");
			const firstRow = table.insertRow();
			const secondRow = table.insertRow();
			firstRow.insertCell().textContent = "Name";
			firstRow.insertCell().textContent = "Status";
			secondRow.insertCell().textContent = "Ada";
			secondRow.insertCell().textContent = "Done";

			applyTableStyle(
				table,
				normalizeTableStyle({
					headerRow: true,
					compact: false,
					borderRadius: 12,
					columnWidths: ["120", ""],
					columnAlignments: [
						{horizontal: "center", vertical: "middle"},
						{horizontal: "right", vertical: "bottom"},
					],
				}),
				true,
			);

			expect(table.classList.contains("beautiful-table-native")).toBe(true);
			expect(table.classList.contains("is-beautiful-table-active")).toBe(true);
			expect(table.getAttribute("data-beautiful-styled")).toBe("true");
			expect(table.style.getPropertyValue("--beautiful-table-radius")).toBe("12px");
			expect(table.style.tableLayout).toBe("fixed");
			expect(table.style.width).toBe("184px");
			expect(table.style.minWidth).toBe("184px");
			expect(
				table.querySelectorAll("colgroup[data-beautiful-generated='true'] col"),
			).toHaveLength(2);
			expect(table.rows[0]?.cells[0]?.dataset.beautifulHorizontalAlign).toBe("center");
			expect(table.rows[0]?.cells[0]?.dataset.beautifulVerticalAlign).toBe("middle");
			expect(table.rows[1]?.cells[1]?.dataset.beautifulHorizontalAlign).toBe("right");
			expect(table.rows[1]?.cells[1]?.dataset.beautifulVerticalAlign).toBe("bottom");

			clearTableStyle(table);

			expect(table.classList.contains("beautiful-table-native")).toBe(false);
			expect(table.classList.contains("is-beautiful-table-active")).toBe(false);
			expect(table.hasAttribute("data-beautiful-styled")).toBe(false);
			expect(table.style.getPropertyValue("--beautiful-table-radius")).toBe("");
			expect(table.style.width).toBe("");
			expect(table.querySelector("colgroup[data-beautiful-generated='true']")).toBeNull();
			expect(table.rows[0]?.cells[0]?.dataset.beautifulHorizontalAlign).toBeUndefined();
			expect(table.rows[0]?.cells[0]?.dataset.beautifulVerticalAlign).toBeUndefined();
		});

		it("wraps styled tables in a horizontal scroll container and unwraps on clear", () => {
			const host = document.createElement("div");
			Object.defineProperty(host, "clientWidth", {value: 800, configurable: true});
			const table = document.createElement("table");
			const row = table.insertRow();
			row.insertCell().textContent = "A";
			row.insertCell().textContent = "B";
			host.append(table);
			document.body.append(host);

			applyTableStyle(
				table,
				normalizeTableStyle({
					columnWidths: ["320", "360"],
				}),
				false,
			);

			const wrapper = table.parentElement;
			expect(wrapper).not.toBe(host);
			expect(wrapper?.classList.contains("beautiful-table-scroll-container")).toBe(true);
			expect(wrapper?.classList.contains("is-beautiful-table-scrollable")).toBe(false);
			expect(wrapper?.style.width).toBe("");
			expect(wrapper?.parentElement).toBe(host);
			expect(table.style.width).toBe("680px");

			applyTableStyle(
				table,
				normalizeTableStyle({
					columnWidths: ["320", "360"],
				}),
				false,
			);

			expect(host.querySelectorAll(".beautiful-table-scroll-container")).toHaveLength(1);

			clearTableStyle(table);

			expect(table.parentElement).toBe(host);
			expect(host.querySelector(".beautiful-table-scroll-container")).toBeNull();
		});

		it("enables horizontal scrolling only when a styled table exceeds its container", () => {
			const host = document.createElement("div");
			Object.defineProperty(host, "clientWidth", {value: 420, configurable: true});
			const table = document.createElement("table");
			const row = table.insertRow();
			row.insertCell().textContent = "A";
			row.insertCell().textContent = "B";
			host.append(table);
			document.body.append(host);

			applyTableStyle(
				table,
				normalizeTableStyle({
					columnWidths: ["320", "360"],
				}),
				false,
			);

			expect(
				table.parentElement?.classList.contains("is-beautiful-table-scrollable"),
			).toBe(true);
			expect(table.parentElement?.style.width).toBe("420px");
		});

		it("removes scrollability and locked width when a table becomes short again", () => {
			// 宽表变回短表时，滚动容器必须回到“无滚动感”的状态。
			const host = document.createElement("div");
			Object.defineProperty(host, "clientWidth", {value: 420, configurable: true});
			const table = document.createElement("table");
			const row = table.insertRow();
			row.insertCell().textContent = "A";
			row.insertCell().textContent = "B";
			host.append(table);
			document.body.append(host);

			applyTableStyle(
				table,
				normalizeTableStyle({
					columnWidths: ["320", "360"],
				}),
				false,
			);

			expect(table.parentElement?.classList.contains("is-beautiful-table-scrollable")).toBe(true);
			expect(table.parentElement?.style.width).toBe("420px");

			applyTableStyle(
				table,
				normalizeTableStyle({
					columnWidths: ["120", "140"],
				}),
				false,
			);

			expect(table.parentElement?.classList.contains("is-beautiful-table-scrollable")).toBe(false);
			expect(table.parentElement?.style.width).toBe("");
			expect(table.style.width).toBe("260px");
		});

		it("locks wide reading-mode tables to the preview pane width", () => {
			// 阅读模式外层可能很宽，真正可视区域应以 markdown-preview-sizer 为准。
			const rendered = document.createElement("div");
			rendered.className = "markdown-rendered";
			Object.defineProperty(rendered, "clientWidth", {value: 980, configurable: true});
			const previewSizer = document.createElement("div");
			previewSizer.className = "markdown-preview-sizer";
			Object.defineProperty(previewSizer, "clientWidth", {value: 460, configurable: true});
			const table = document.createElement("table");
			const row = table.insertRow();
			row.insertCell().textContent = "A";
			row.insertCell().textContent = "B";
			previewSizer.append(table);
			rendered.append(previewSizer);
			document.body.append(rendered);

			applyTableStyle(
				table,
				normalizeTableStyle({
					columnWidths: ["360", "420"],
				}),
				false,
			);

			expect(table.parentElement?.classList.contains("is-beautiful-table-scrollable")).toBe(true);
			expect(table.parentElement?.style.width).toBe("460px");
			expect(table.style.width).toBe("780px");
		});

		it("locks wide live-preview tables to the editor content width", () => {
			// 编辑模式要避免拿到更宽的外层节点，否则滚动距离会被压得很短。
			const sourceView = document.createElement("div");
			sourceView.className = "markdown-source-view mod-cm6";
			Object.defineProperty(sourceView, "clientWidth", {value: 1200, configurable: true});
			const content = document.createElement("div");
			content.className = "cm-content";
			Object.defineProperty(content, "clientWidth", {value: 520, configurable: true});
			const tableWidget = document.createElement("div");
			tableWidget.className = "cm-table-widget markdown-rendered";
			Object.defineProperty(tableWidget, "clientWidth", {value: 900, configurable: true});
			const tableWrapper = document.createElement("div");
			tableWrapper.className = "table-wrapper";
			const table = document.createElement("table");
			const row = table.insertRow();
			row.insertCell().textContent = "A";
			row.insertCell().textContent = "B";
			tableWrapper.append(table);
			tableWidget.append(tableWrapper);
			content.append(tableWidget);
			sourceView.append(content);
			document.body.append(sourceView);

			applyTableStyle(
				table,
				normalizeTableStyle({
					columnWidths: ["380", "460"],
				}),
				false,
			);

			const scrollContainer = tableWrapper.parentElement;
			expect(table.parentElement).toBe(tableWrapper);
			expect(scrollContainer?.classList.contains("beautiful-table-scroll-container")).toBe(true);
			expect(scrollContainer?.classList.contains("is-beautiful-table-scrollable")).toBe(true);
			expect(scrollContainer?.style.width).toBe("520px");
			expect(table.style.width).toBe("840px");
		});

		it("uses the readable line width when live-preview content is wider than the table widget", () => {
			// 开启限制行宽时，.cm-content 仍可能很宽，但真实可视表格盒子是较窄的 widget。
			const sourceView = document.createElement("div");
			sourceView.className = "markdown-source-view mod-cm6";
			Object.defineProperty(sourceView, "clientWidth", {value: 1200, configurable: true});
			const content = document.createElement("div");
			content.className = "cm-content";
			Object.defineProperty(content, "clientWidth", {value: 1200, configurable: true});
			const tableWidget = document.createElement("div");
			tableWidget.className = "cm-table-widget markdown-rendered";
			Object.defineProperty(tableWidget, "clientWidth", {value: 700, configurable: true});
			const tableWrapper = document.createElement("div");
			tableWrapper.className = "table-wrapper";
			const table = document.createElement("table");
			const row = table.insertRow();
			row.insertCell().textContent = "A";
			row.insertCell().textContent = "B";
			tableWrapper.append(table);
			tableWidget.append(tableWrapper);
			content.append(tableWidget);
			sourceView.append(content);
			document.body.append(sourceView);

			applyTableStyle(
				table,
				normalizeTableStyle({
					columnWidths: ["351", "351"],
				}),
				false,
			);

			const scrollContainer = tableWrapper.parentElement;
			expect(scrollContainer?.classList.contains("is-beautiful-table-scrollable")).toBe(true);
			expect(scrollContainer?.style.width).toBe("700px");
			expect(table.style.width).toBe("702px");
		});

		it("enables scrolling when live-preview padding clips a table border inside readable width", () => {
			// 表格本体可能比 widget 窄，但加上 Live Preview 的 handle padding / margin 后仍会裁掉右边框。
			const sourceView = document.createElement("div");
			sourceView.className = "markdown-source-view mod-cm6";
			const content = document.createElement("div");
			content.className = "cm-content";
			Object.defineProperty(content, "clientWidth", {value: 1200, configurable: true});
			const tableWidget = document.createElement("div");
			tableWidget.className = "cm-table-widget markdown-rendered";
			Object.defineProperty(tableWidget, "clientWidth", {value: 700, configurable: true});
			const tableWrapper = document.createElement("div");
			tableWrapper.className = "table-wrapper";
			const table = document.createElement("table");
			const row = table.insertRow();
			row.insertCell().textContent = "A";
			row.insertCell().textContent = "B";
			tableWrapper.append(table);
			tableWidget.append(tableWrapper);
			content.append(tableWidget);
			sourceView.append(content);
			document.body.append(sourceView);

			applyTableStyle(
				table,
				normalizeTableStyle({
					columnWidths: ["345", "346"],
				}),
				false,
			);
			const scrollContainer = tableWrapper.parentElement;
			Object.defineProperty(scrollContainer, "clientWidth", {
				value: 700,
				configurable: true,
			});
			Object.defineProperty(scrollContainer, "scrollWidth", {
				value: 720,
				configurable: true,
			});

			applyTableStyle(
				table,
				normalizeTableStyle({
					columnWidths: ["345", "346"],
				}),
				false,
			);

			expect(scrollContainer?.classList.contains("is-beautiful-table-scrollable")).toBe(true);
			expect(scrollContainer?.style.width).toBe("700px");
			expect(table.style.width).toBe("691px");
		});

		it("wraps the live-preview table-wrapper instead of nesting inside it", () => {
			const tableWidget = document.createElement("div");
			tableWidget.className = "cm-table-widget markdown-rendered";
			const tableWrapper = document.createElement("div");
			tableWrapper.className = "table-wrapper";
			const table = document.createElement("table");
			const row = table.insertRow();
			row.insertCell().textContent = "A";
			row.insertCell().textContent = "B";
			tableWrapper.append(table);
			tableWidget.append(tableWrapper);
			document.body.append(tableWidget);

			applyTableStyle(
				table,
				normalizeTableStyle({
					columnWidths: ["120", "140"],
				}),
				false,
			);

			const scrollContainer = tableWrapper.parentElement;
			expect(table.parentElement).toBe(tableWrapper);
			expect(scrollContainer?.classList.contains("beautiful-table-scroll-container")).toBe(true);
			expect(scrollContainer?.parentElement).toBe(tableWidget);
			expect(scrollContainer?.firstElementChild).toBe(tableWrapper);
			expect(tableWrapper.firstElementChild).toBe(table);

			clearTableStyle(table);

			expect(table.parentElement).toBe(tableWrapper);
			expect(tableWrapper.parentElement).toBe(tableWidget);
			expect(tableWidget.querySelector(".beautiful-table-scroll-container")).toBeNull();
		});

		it("does not force horizontal alignment into MathJax internals", () => {
			const css = readFileSync(
				"styles.css",
				"utf8",
			);

			expect(css).not.toMatch(
				/table\.beautiful-table-native\s+th\[data-beautiful-horizontal-align\]\s+\*,\s*table\.beautiful-table-native\s+td\[data-beautiful-horizontal-align\]\s+\*\s*\{/,
			);
			expect(css).toContain("td[data-beautiful-horizontal-align] .math");
			expect(css).toContain("td[data-beautiful-horizontal-align] mjx-container.MathJax");
			expect(css).not.toMatch(/data-beautiful-horizontal-align[^\{]+mjx-mtd/);
			expect(css).not.toMatch(/data-beautiful-horizontal-align[^\{]+mjx-table/);
		});

		it("keeps styled tables horizontally scrollable when they exceed the viewport", () => {
			const css = readFileSync(
				"styles.css",
				"utf8",
			);

			expect(css).toContain(".beautiful-table-scroll-container");
			expect(css).toContain("--beautiful-table-scroll-padding: 2px");
			expect(css).toContain("padding: var(--beautiful-table-scroll-padding)");
			expect(css).toContain("overflow-x: hidden");
			expect(css).toContain(".beautiful-table-scroll-container.is-beautiful-table-scrollable");
			expect(css).toContain("overflow-x: auto");
			expect(css).toContain("overflow-y: hidden");
			expect(css).toContain("-webkit-overflow-scrolling: touch");
		});

		it("keeps live-preview table handles inside the scroll wrapper visible", () => {
			const css = readFileSync(
				"styles.css",
				"utf8",
			);

			expect(css).toContain(
				".markdown-source-view.mod-cm6 .cm-table-widget .beautiful-table-scroll-container",
			);
			expect(css).toContain("--beautiful-table-live-preview-scroll-padding: 10px 2px 12px 12px");
			expect(css).toContain("padding: var(--beautiful-table-live-preview-scroll-padding)");
			expect(css).toContain(
				".markdown-source-view.mod-cm6 .cm-table-widget .table-wrapper:has(.beautiful-table-scroll-container)",
			);
			expect(css).toContain(
				".markdown-source-view.mod-cm6 .cm-table-widget .beautiful-table-scroll-container > .table-wrapper",
			);
			expect(css).toContain("overflow: visible");
			expect(css).toContain(
				".markdown-source-view.mod-cm6 .cm-embed-block.cm-table-widget.markdown-rendered:has(.beautiful-table-scroll-container)",
			);
			expect(css).toContain(
				".beautiful-table-scroll-container > .table-wrapper > table.beautiful-table-native",
			);
		});

		it("keeps active live-preview handle padding compatible with Obsidian drag borders", () => {
			const css = readFileSync(
				"styles.css",
				"utf8",
			);

			expect(css).toMatch(
				/th\.mod-active-row-handle,\n\.markdown-source-view\.mod-cm6 \.cm-table-widget table\.beautiful-table-native th\.mod-active-col-handle \{\n\tpadding: 0 !important;/,
			);
			expect(css).toContain(
				"Keep Obsidian's handle cell padding split intact so drag target borders align.",
			);
			expect(css).toMatch(
				/th\.mod-active-row-handle > \.table-cell-wrapper,\n\.markdown-source-view\.mod-cm6 \.cm-table-widget table\.beautiful-table-native th\.mod-active-col-handle > \.table-cell-wrapper \{[\s\S]*?\n\tpadding: var\(--beautiful-table-cell-padding\) !important;/,
			);
			expect(css).toMatch(
				/table\.beautiful-table-native\.is-beautiful-compact th\.mod-active-row-handle > \.table-cell-wrapper,\n\.markdown-source-view\.mod-cm6 \.cm-table-widget table\.beautiful-table-native\.is-beautiful-compact th\.mod-active-col-handle > \.table-cell-wrapper \{\n\tpadding: var\(--beautiful-table-compact-cell-padding\) !important;/,
			);
		});

		it("allows narrow table cell text to wrap inside fixed-width columns", () => {
			const css = readFileSync(
				"styles.css",
				"utf8",
			);

			expect(css).toMatch(
				/\.markdown-rendered table\.beautiful-table-native th,[\s\S]*?\.markdown-source-view\.mod-cm6 \.cm-table-widget table\.beautiful-table-native td \{[\s\S]*?\n\toverflow-wrap: anywhere;\n\tword-break: normal;/,
			);
			expect(css).toMatch(
				/\.markdown-rendered table\.beautiful-table-native \.table-cell-wrapper,[\s\S]*?table\.beautiful-table-native \.table-cell-wrapper \{\n\tmin-width: 0;\n\toverflow-wrap: anywhere;\n\tword-break: normal;\n\}/,
			);
			expect(css).toMatch(
				/\.markdown-source-view\.mod-cm6 \.cm-table-widget table\.beautiful-table-native \.table-cell-wrapper \.cm-editor,[\s\S]*?\.markdown-source-view\.mod-cm6 \.cm-table-widget table\.beautiful-table-native \.table-cell-wrapper \.cm-line \{\n\tmin-width: 0;\n\tmax-width: 100%;\n\toverflow-wrap: anywhere;\n\tword-break: normal;\n\}/,
			);
			expect(css).toMatch(
				/\.markdown-source-view\.mod-cm6 \.cm-table-widget table\.beautiful-table-native \.table-cell-wrapper \.cm-scroller \{\n\toverflow-x: hidden;\n\}/,
			);
		});

		it("keeps sidebar width step buttons hidden except on coarse pointers", () => {
			const css = readFileSync(
				"styles.css",
				"utf8",
			);

			expect(css).toMatch(
				/\.beautiful-table-sidebar-width-button \{\n\tdisplay: none;\n\}/,
			);
			expect(css).toMatch(
				/@media \(pointer: coarse\) \{\n\t\.beautiful-table-sidebar-width-button \{\n\t\tdisplay: inline-flex;\n\t\}\n\}/,
			);
		});

		it("keeps compact sidebar toggle settings inline in narrow containers", () => {
			const css = readFileSync(
				"styles.css",
				"utf8",
			);

			expect(css).toMatch(
				/\.beautiful-table-sidebar \.setting-item\.beautiful-table-sidebar-table-style-toggle \{\n\t\talign-items: center;\n\t\tflex-direction: row;\n\t\tgap: 10px;\n\t\tmin-height: 72px;\n\t\}/,
			);
			expect(css).toMatch(
				/\.beautiful-table-sidebar \.setting-item\.beautiful-table-sidebar-table-style-toggle \.setting-item-name \{\n\t\tdisplay: -webkit-box;\n\t\tline-height: 1\.25;\n\t\toverflow: hidden;\n\t\twhite-space: normal;\n\t\t-webkit-box-orient: vertical;\n\t\t-webkit-line-clamp: 2;\n\t\}/,
			);
			expect(css).toMatch(
				/\.beautiful-table-sidebar \.setting-item\.beautiful-table-sidebar-table-style-toggle \.setting-item-control \{\n\t\tflex: 0 0 auto;\n\t\tjustify-content: flex-end;/,
			);
		});

		it("keeps non-column sidebar settings visually separated from the mobile background", () => {
			const css = readFileSync(
				"styles.css",
				"utf8",
			);

			expect(css).toMatch(
				/\.beautiful-table-sidebar \.setting-item:not\(\.beautiful-table-sidebar-column-setting\) \{[\s\S]*?background: color-mix\(/,
			);
			expect(css).toMatch(
				/\.beautiful-table-sidebar \.setting-item:not\(\.beautiful-table-sidebar-column-setting\) \{[\s\S]*?border: 1px solid/,
			);
			expect(css).toMatch(
				/\.beautiful-table-sidebar \.setting-item:not\(\.beautiful-table-sidebar-column-setting\) \{[\s\S]*?border-radius: 10px;/,
			);
			expect(css).toMatch(
				/\.beautiful-table-sidebar \.setting-item:not\(\.beautiful-table-sidebar-column-setting\) \{[\s\S]*?padding-inline: 14px;/,
			);
		});

		it("keeps narrow sidebar column width inputs on the control row", () => {
			const css = readFileSync(
				"styles.css",
				"utf8",
			);

			expect(css).toMatch(
				/@container beautiful-table-sidebar \(max-width: 420px\) \{[\s\S]*?\.beautiful-table-sidebar-column-setting \.setting-item-info \{\n\t\tflex: 1 1 auto;\n\t\tmargin-right: 8px;\n\t\tmin-width: 0;\n\t\}/,
			);
			expect(css).toMatch(
				/@container beautiful-table-sidebar \(max-width: 420px\) \{[\s\S]*?\.beautiful-table-sidebar-column-setting \.setting-item-control \{\n\t\tdisplay: grid;\n\t\tflex: 0 0 auto;\n\t\tgap: 6px;\n\t\tgrid-template-columns: minmax\(72px, 96px\) repeat\(2, minmax\(28px, auto\)\);\n\t\tjustify-content: end;\n\t\tmargin-inline-start: auto;\n\t\twidth: auto;\n\t\}/,
			);
			expect(css).toMatch(
				/@media \(pointer: coarse\) \{\n\t@container beautiful-table-sidebar \(max-width: 420px\) \{\n\t\t\.beautiful-table-sidebar-column-setting \.setting-item-control \{\n\t\t\tgrid-template-columns: minmax\(72px, 96px\) repeat\(4, minmax\(28px, auto\)\);\n\t\t\}\n\t\}\n\}/,
			);
			expect(css).toMatch(
				/@container beautiful-table-sidebar \(max-width: 300px\) \{[\s\S]*?\.beautiful-table-sidebar-column-setting \.setting-item-control \{\n\t\tdisplay: grid;\n\t\tgap: 6px;\n\t\tgrid-template-columns: minmax\(72px, 1fr\) repeat\(4, minmax\(28px, auto\)\);\n\t\}/,
			);
			expect(css).toMatch(
				/\.beautiful-table-sidebar-column-setting \.setting-item-control input\[type="text"\],\n\t\.beautiful-table-sidebar-column-setting \.setting-item-control input\[type="number"\] \{\n\t\tmin-width: 0;\n\t\twidth: 100%;\n\t\}/,
			);
			expect(css).not.toContain("grid-column: 1 / -1");
		});

		it("keeps repeated spacing values centralized as CSS tokens", () => {
			const css = readFileSync(
				"styles.css",
				"utf8",
			);

			expect(css).toContain("--beautiful-table-block-margin: 1rem 0");
			expect(css).toContain("--beautiful-table-cell-padding: 12px 16px");
			expect(css).toContain("--beautiful-table-compact-cell-padding: 8px");
			expect(css).toContain("--beautiful-table-live-preview-margin: 0.35rem 0");
			expect(css).toContain("margin: var(--beautiful-table-block-margin)");
			expect(css).toContain("padding: var(--beautiful-table-cell-padding) !important");
			expect(css).toContain("padding: var(--beautiful-table-compact-cell-padding) !important");
		});

		it("keeps the CSS organized by documented styling layers", () => {
			const css = readFileSync(
				"styles.css",
				"utf8",
			);
			const sections = [
				"/* 1. Theme tokens */",
				"/* 2. Native Obsidian table baseline before plugin binding */",
				"/* 3. Styled table shell shared by Reading Mode and Live Preview */",
				"/* 4. Scroll container",
				"/* 5. Reading Mode and Live Preview adapters",
				"/* 6. Styled table cells and alignment */",
				"/* 7. Table states, handles, stripes, and active highlight */",
				"/* 8. Sidebar layout and column controls */",
				"/* 9. Renderer fallback styles",
			];
			const sectionPositions = sections.map((section) => css.indexOf(section));

			expect(sectionPositions.every((position) => position >= 0)).toBe(true);
			expect(sectionPositions).toEqual([...sectionPositions].sort((a, b) => a - b));
		});

		it("keeps renderer fallback styles available outside Obsidian mode scopes", () => {
			const css = readFileSync(
				"styles.css",
				"utf8",
			);
			const fallbackStart = css.indexOf("/* 9. Renderer fallback styles");
			const fallbackCss = css.slice(fallbackStart);

			expect(fallbackStart).toBeGreaterThanOrEqual(0);
			expect(fallbackCss).toMatch(
				/table\.beautiful-table-native \{[\s\S]*?margin: var\(--beautiful-table-block-margin\);[\s\S]*?border-collapse: separate !important;[\s\S]*?border-radius: var\(--beautiful-table-radius, 8px\);/,
			);
			expect(fallbackCss).toMatch(
				/table\.beautiful-table-native th,\ntable\.beautiful-table-native td \{[\s\S]*?padding: var\(--beautiful-table-cell-padding\) !important;[\s\S]*?vertical-align: top;/,
			);
			expect(css).toMatch(
				/\.markdown-rendered table\.beautiful-table-native\.is-beautiful-compact th,[\s\S]*?table\.beautiful-table-native\.is-beautiful-compact td \{\n\tpadding: var\(--beautiful-table-compact-cell-padding\) !important;/,
			);
			expect(css).toMatch(
				/\.markdown-rendered table\.beautiful-table-native th,\n\.markdown-source-view\.mod-cm6 \.cm-table-widget table\.beautiful-table-native th,\ntable\.beautiful-table-native th \{[\s\S]*?background: var\(--beautiful-table-header-bg\);[\s\S]*?font-weight: 600;/,
			);
			expect(css).toMatch(
				/\.markdown-rendered table\.beautiful-table-native\.is-beautiful-no-header-row th,\n\.markdown-source-view\.mod-cm6 \.cm-table-widget table\.beautiful-table-native\.is-beautiful-no-header-row th,\ntable\.beautiful-table-native\.is-beautiful-no-header-row th \{[\s\S]*?background: var\(--beautiful-table-bg\);[\s\S]*?font-weight: 400;/,
			);
			expect(css).toMatch(
				/\.markdown-rendered table\.beautiful-table-native th:last-child,[\s\S]*?table\.beautiful-table-native td:last-child \{\n\tborder-right: none;/,
			);
			expect(css).toMatch(
				/\.markdown-rendered table\.beautiful-table-native\.is-beautiful-table-active,\n\.markdown-source-view\.mod-cm6 \.cm-table-widget table\.beautiful-table-native\.is-beautiful-table-active,\ntable\.beautiful-table-native\.is-beautiful-table-active \{\n\tbox-shadow: var\(--beautiful-table-active-shadow\);/,
			);
			expect(css).toMatch(
				/\.markdown-rendered table\.beautiful-table-native tr:last-child td:last-child,\n\.markdown-source-view\.mod-cm6 \.cm-table-widget table\.beautiful-table-native tr:last-child td:last-child,\ntable\.beautiful-table-native tr:last-child td:last-child \{\n\tborder-bottom-right-radius: var\(--beautiful-table-radius, 8px\);/,
			);
			expect(fallbackCss).not.toMatch(/table\.beautiful-table-native\.is-beautiful-table-active \{/);
			expect(fallbackCss).not.toMatch(/table\.beautiful-table-native\.is-beautiful-compact th,/);
			expect(fallbackCss).not.toMatch(/table\.beautiful-table-native th \{/);
			expect(fallbackCss).not.toMatch(/table\.beautiful-table-native th:last-child,/);
		});

		it("keeps MathJax internal alignment styles when centering a formula column", () => {
			const table = document.createElement("table");
			const row = table.insertRow();
			const formulaCell = row.insertCell();
			const noteCell = row.insertCell();
			const mathWrapper = document.createElement("span");
			const mathContainer = document.createElement("mjx-container");
			const mathTableCell = document.createElement("mjx-mtd");

			mathWrapper.className = "math math-block is-loaded";
			mathContainer.className = "MathJax";
			mathTableCell.style.textAlign = "right";
			mathContainer.append(mathTableCell);
			mathWrapper.append(mathContainer);
			formulaCell.append(mathWrapper);
			noteCell.textContent = "ok";

			applyTableStyle(
				table,
				normalizeTableStyle({
					columnAlignments: [
						{horizontal: "center", vertical: null},
						{horizontal: "left", vertical: null},
					],
				}),
				true,
			);

			expect(formulaCell.dataset.beautifulHorizontalAlign).toBe("center");
			expect(formulaCell.style.textAlign).toBe("center");
			expect(mathTableCell.style.textAlign).toBe("right");
			expect(mathWrapper.style.textAlign).toBe("");
			expect(mathContainer.style.textAlign).toBe("");
		});
	});

	describe("best-fit column widths", () => {
		function getNumericBestFitWidths(table: HTMLTableElement): number[] {
			return buildBestFitColumnWidths(table).map((value) =>
				Number.parseInt(value, 10),
			);
		}

		it("ignores Obsidian transient selection classes when measuring columns", () => {
			const table = document.createElement("table");
			const headerRow = table.createTHead().insertRow();
			headerRow.insertCell().textContent = "Long header content for first column";
			headerRow.insertCell().textContent = "Long header content for second column";
			const bodyRow = table.createTBody().insertRow();
			bodyRow.insertCell().textContent = "";
			bodyRow.insertCell().textContent = "";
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

			const stableWidths = buildBestFitColumnWidths(table);
			headerRow.cells[1]?.classList.add(
				"mod-active-col-handle",
				"is-selected",
				"top",
			);

			expect(buildBestFitColumnWidths(table)).toEqual(stableWidths);
			expect(headerRow.cells[1]?.classList.contains("mod-active-col-handle")).toBe(true);
			expect(headerRow.cells[1]?.classList.contains("is-selected")).toBe(true);
		});

		it.each([
			{name: "header A1 cell", row: "head", columnIndex: 0, editorText: "A1"},
			{name: "header B1 cell", row: "head", columnIndex: 1, editorText: "B1"},
			{name: "empty cell below A1", row: "body", columnIndex: 0, editorText: ""},
			{name: "empty cell below B1", row: "body", columnIndex: 1, editorText: ""},
		] as const)("ignores active CodeMirror cell editor text when measuring $name", ({
			columnIndex,
			editorText,
			row,
		}) => {
			const table = document.createElement("table");
			const headerRow = table.createTHead().insertRow();
			headerRow.insertCell().textContent = "A1";
			headerRow.insertCell().textContent = "B1";
			const bodyRow = table.createTBody().insertRow();
			bodyRow.insertCell().textContent = "";
			bodyRow.insertCell().textContent = "";
			document.body.append(table);

			const stableWidths = buildBestFitColumnWidths(table);
			const activeEditorLine = document.createElement("div");
			activeEditorLine.className = "cm-active cm-line";
			activeEditorLine.textContent = editorText;
			const targetCell = row === "head"
				? headerRow.cells[columnIndex]
				: bodyRow.cells[columnIndex];
			targetCell?.append(activeEditorLine);

			expect(buildBestFitColumnWidths(table)).toEqual(stableWidths);
		});

		it("keeps tiny two-column tables compact instead of filling the viewport", () => {
			const wrapper = document.createElement("div");
			Object.defineProperty(wrapper, "clientWidth", {value: 720, configurable: true});

			const table = document.createElement("table");
			const headerRow = table.createTHead().insertRow();
			headerRow.insertCell().textContent = "A1";
			headerRow.insertCell().textContent = "B1";
			const bodyRow = table.createTBody().insertRow();
			bodyRow.insertCell().textContent = "";
			bodyRow.insertCell().textContent = "";
			wrapper.append(table);
			document.body.append(wrapper);

			const widths = getNumericBestFitWidths(table);

			expect(widths).toHaveLength(2);
			expect(Math.max(...widths)).toBeLessThanOrEqual(90);
			expect(widths.reduce((total, width) => total + width, 0)).toBeLessThanOrEqual(180);
		});

		it("keeps numeric columns compact beside descriptive text", () => {
			const wrapper = document.createElement("div");
			Object.defineProperty(wrapper, "clientWidth", {value: 720, configurable: true});

			const table = document.createElement("table");
			const headerRow = table.createTHead().insertRow();
			headerRow.insertCell().textContent = "ID";
			headerRow.insertCell().textContent = "Description";
			headerRow.insertCell().textContent = "Count";

			for (const [id, description, count] of [
				["1", "这个条目包含较长的说明文字，需要比编号列获得更多空间", "12"],
				["2", "A longer English explanation should remain readable in the main content column", "240"],
				["3", "短说明", "8"],
			]) {
				const row = table.createTBody().insertRow();
				row.insertCell().textContent = id;
				row.insertCell().textContent = description;
				row.insertCell().textContent = count;
			}

			wrapper.append(table);
			document.body.append(wrapper);

			const widths = getNumericBestFitWidths(table);

			expect(widths).toHaveLength(3);
			expect(widths[1]).toBeGreaterThan(widths[0]);
			expect(widths[1]).toBeGreaterThan(widths[2]);
			expect(widths[0]).toBeLessThan(140);
			expect(widths[2]).toBeLessThan(150);
		});

		it("does not let a path-like code column dominate prose columns", () => {
			const wrapper = document.createElement("div");
			Object.defineProperty(wrapper, "clientWidth", {value: 760, configurable: true});

			const table = document.createElement("table");
			const headerRow = table.createTHead().insertRow();
			headerRow.insertCell().textContent = "Path";
			headerRow.insertCell().textContent = "Description";
			const body = table.createTBody();
			const firstRow = body.insertRow();
			firstRow.insertCell().textContent =
				"/Users/qiming/Desktop/plugs/beautiful-table/src/styles/column-widths.ts";
			firstRow.insertCell().textContent =
				"这是一段说明文字，用来验证路径列不会因为源码字符串很长而压过正文列";
			const secondRow = body.insertRow();
			secondRow.insertCell().textContent =
				"src/core/table-controller.ts";
			secondRow.insertCell().textContent =
				"Description content should still receive enough preferred width.";

			wrapper.append(table);
			document.body.append(wrapper);

			const widths = getNumericBestFitWidths(table);

			expect(widths).toHaveLength(2);
			expect(widths[0]).toBeLessThanOrEqual(widths[1]);
			expect(widths[0]).toBeLessThan(240);
			expect(widths[1]).toBeGreaterThan(170);
		});

		it("uses embedded media width as fixed content demand", () => {
			const wrapper = document.createElement("div");
			Object.defineProperty(wrapper, "clientWidth", {value: 640, configurable: true});

			const table = document.createElement("table");
			const headerRow = table.createTHead().insertRow();
			headerRow.insertCell().textContent = "Image";
			headerRow.insertCell().textContent = "Note";
			const bodyRow = table.createTBody().insertRow();
			const imageCell = bodyRow.insertCell();
			const noteCell = bodyRow.insertCell();
			const image = document.createElement("img");
			image.setAttribute("width", "180");
			imageCell.append(image);
			noteCell.textContent = "ok";
			wrapper.append(table);
			document.body.append(wrapper);

			const widths = getNumericBestFitWidths(table);

			expect(widths).toHaveLength(2);
			expect(widths[0]).toBeGreaterThan(200);
			expect(widths[0]).toBeLessThan(240);
			expect(widths[0]).toBeGreaterThan(widths[1]);
		});

		it("keeps reset widths stable for responsive images without explicit width", () => {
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

			let currentImageColumnWidth = 160;
			imageCell.getBoundingClientRect = () =>
				({
					width: currentImageColumnWidth,
					height: 240,
					top: 0,
					left: 0,
					right: currentImageColumnWidth,
					bottom: 240,
					x: 0,
					y: 0,
					toJSON: () => ({}),
				}) as DOMRect;

			const firstWidths = getNumericBestFitWidths(table);
			currentImageColumnWidth = firstWidths[1] ?? currentImageColumnWidth;
			const secondWidths = getNumericBestFitWidths(table);

			expect(secondWidths).toEqual(firstWidths);
			expect(firstWidths[1]).toBeGreaterThan(150);
			expect(firstWidths[1]).toBeLessThan(230);
			expect(firstWidths[1]).toBeGreaterThan(firstWidths[0] ?? 0);
			expect(firstWidths[1]).toBeGreaterThan(firstWidths[2] ?? 0);
		});

		it("prefers rendered math width over raw tex source length", () => {
			const wrapper = document.createElement("div");
			Object.defineProperty(wrapper, "clientWidth", {value: 640, configurable: true});

			const table = document.createElement("table");
			const headerRow = table.createTHead().insertRow();
			headerRow.insertCell().textContent = "Formula";
			headerRow.insertCell().textContent = "Note";
			const bodyRow = table.createTBody().insertRow();
			const formulaCell = bodyRow.insertCell();
			const noteCell = bodyRow.insertCell();
			const mathWrapper = document.createElement("span");
			mathWrapper.className = "math math-block";
			mathWrapper.textContent =
				"\\begin{aligned} \\oint_{\\partial \\Omega} \\mathbf{F} \\cdot d\\mathbf{S} &= \\iiint_{\\Omega} \\nabla \\cdot \\mathbf{F} \\, dV \\cr &= \\lim_{n \\to \\infty} \\sum_{k=1}^{n} \\frac{\\partial F_k}{\\partial x_k} \\cdot \\Delta V_k \\end{aligned}";
			const mathRender = document.createElement("mjx-container");
			Object.defineProperty(mathRender, "scrollWidth", {value: 168, configurable: true});
			Object.defineProperty(mathRender, "clientWidth", {value: 168, configurable: true});
			mathRender.getBoundingClientRect = () =>
				({
					width: 168,
					height: 32,
					top: 0,
					left: 0,
					right: 168,
					bottom: 32,
					x: 0,
					y: 0,
					toJSON: () => ({}),
				}) as DOMRect;
			mathWrapper.append(mathRender);
			formulaCell.append(mathWrapper);
			noteCell.textContent = "ok";
			wrapper.append(table);
			document.body.append(wrapper);

			const widths = getNumericBestFitWidths(table);

			expect(widths).toHaveLength(2);
			expect(widths[0]).toBeGreaterThan(160);
			expect(widths[0]).toBeLessThan(260);
			expect(widths[0]).toBeGreaterThan(widths[1]);
		});

		it("keeps math-based widths stable across repeated recalculation", () => {
			const wrapper = document.createElement("div");
			Object.defineProperty(wrapper, "clientWidth", {value: 720, configurable: true});

			const table = document.createElement("table");
			const headerRow = table.createTHead().insertRow();
			headerRow.insertCell().textContent = "Formula";
			headerRow.insertCell().textContent = "Note";
			const bodyRow = table.createTBody().insertRow();
			const formulaCell = bodyRow.insertCell();
			const noteCell = bodyRow.insertCell();
			const mathWrapper = document.createElement("span");
			mathWrapper.className = "math math-block";
			const mathRender = document.createElement("mjx-container");
			const mathInner = document.createElement("mjx-mtable");
			mathInner.style.minWidth = "10.5em";
			mathRender.append(mathInner);
			Object.defineProperty(mathRender, "scrollWidth", {value: 360, configurable: true});
			Object.defineProperty(mathRender, "clientWidth", {value: 360, configurable: true});
			mathRender.getBoundingClientRect = () =>
				({
					width: 360,
					height: 32,
					top: 0,
					left: 0,
					right: 360,
					bottom: 32,
					x: 0,
					y: 0,
					toJSON: () => ({}),
				}) as DOMRect;
			mathWrapper.append(mathRender);
			formulaCell.append(mathWrapper);
			noteCell.textContent = "ok";
			wrapper.append(table);
			document.body.append(wrapper);

			const firstWidths = getNumericBestFitWidths(table);
			const secondWidths = getNumericBestFitWidths(table);

			expect(firstWidths[0]).toBeGreaterThan(160);
			expect(firstWidths[0]).toBeLessThan(260);
			expect(secondWidths[0]).toBe(firstWidths[0]);
			expect(secondWidths[1]).toBe(firstWidths[1]);
		});

		it("keeps reasonable multi-column tables within the available width", () => {
			const wrapper = document.createElement("div");
			Object.defineProperty(wrapper, "clientWidth", {value: 760, configurable: true});

			const table = document.createElement("table");
			const headerRow = table.createTHead().insertRow();
			for (const value of ["Name", "Age", "Notes", "Join Date", "Department"]) {
				headerRow.insertCell().textContent = value;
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

			wrapper.append(table);
			document.body.append(wrapper);

			const widths = getNumericBestFitWidths(table);
			const totalWidth = widths.reduce((total, width) => total + width, 0);

			expect(widths).toHaveLength(5);
			expect(totalWidth).toBeLessThanOrEqual(760);
			expect(Math.min(...widths)).toBeGreaterThanOrEqual(64);
			expect(widths[2]).toBeGreaterThan(widths[1]);
		});

		it("smooths extreme neighboring column ratios when distributing width", () => {
			const wrapper = document.createElement("div");
			Object.defineProperty(wrapper, "clientWidth", {value: 720, configurable: true});

			const table = document.createElement("table");
			const headerRow = table.createTHead().insertRow();
			headerRow.insertCell().textContent = "ID";
			headerRow.insertCell().textContent = "Description";
			headerRow.insertCell().textContent = "State";
			const body = table.createTBody();
			const firstRow = body.insertRow();
			firstRow.insertCell().textContent = "1";
			firstRow.insertCell().textContent =
				"many short words should create a large but wrap-friendly description column with enough demand";
			firstRow.insertCell().textContent = "ok";
			const secondRow = body.insertRow();
			secondRow.insertCell().textContent = "2";
			secondRow.insertCell().textContent =
				"another readable sentence keeps the center column important without requiring one huge atom";
			secondRow.insertCell().textContent = "done";

			wrapper.append(table);
			document.body.append(wrapper);

			const widths = getNumericBestFitWidths(table);
			const largestWidth = Math.max(...widths);
			const smallestWidth = Math.min(...widths);

			expect(widths[1]).toBeGreaterThan(widths[0]);
			expect(widths[1]).toBeGreaterThan(widths[2]);
			expect(largestWidth / smallestWidth).toBeLessThanOrEqual(3);
		});
	});
});
