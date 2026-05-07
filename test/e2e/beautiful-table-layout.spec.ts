import {expect, test} from "@playwright/test";
import * as esbuild from "esbuild";
import {readFile} from "node:fs/promises";
import {join} from "node:path";

let beautifulTableCss = "";
let columnWidthBundle = "";

test.beforeAll(async () => {
	beautifulTableCss = await readFile(join(process.cwd(), "styles.css"), "utf8");
	const bundledColumnWidths = await esbuild.build({
		bundle: true,
		entryPoints: [join(process.cwd(), "src/styles/column-widths.ts")],
		format: "iife",
		globalName: "BeautifulTableColumnWidths",
		platform: "browser",
		target: "es2018",
		write: false,
	});
	columnWidthBundle = bundledColumnWidths.outputFiles[0]?.text ?? "";
});

function buildDocument(body: string): string {
	return `<!doctype html>
<html>
<head>
	<meta charset="utf-8">
	<style>${beautifulTableCss}</style>
	<style>
		body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; padding: 24px; }
		.cm-table-widget { width: 900px; }
	</style>
</head>
<body>${body}</body>
</html>`;
}

test.describe("Beautiful Table browser layout", () => {
	test("keeps visible header identity separate from polluted raw text during native drag", async ({page}) => {
		await page.setContent(buildDocument(`
			<div class="markdown-source-view mod-cm6">
				<div class="cm-table-widget">
					<table class="beautiful-table-native" style="table-layout: fixed; width: 816px; min-width: 816px; max-width: none;">
						<colgroup data-beautiful-generated="true">
							<col style="width: 182px">
							<col style="width: 134px">
							<col style="width: 130px">
							<col style="width: 350px">
						</colgroup>
						<thead>
							<tr>
								<th><span class="table-cell-wrapper">Item</span></th>
								<th><span class="table-cell-wrapper">Status</span></th>
								<th><span hidden>Priority</span><span class="table-cell-wrapper">Priority</span></th>
								<th><span hidden>Notes</span><span class="table-cell-wrapper">Notes</span></th>
							</tr>
						</thead>
						<tbody>
							<tr>
								<td>Requirements</td>
								<td>Completed</td>
								<td>High</td>
								<td>Signed off by stakeholders on Apr 15; Product VP, Engineering Director, and QA Lead all approved.</td>
							</tr>
						</tbody>
					</table>
				</div>
			</div>
		`));

		const headerText = await page.locator("th").evaluateAll((headers) => ({
			raw: headers.map((header) => header.textContent?.trim()),
			visible: headers.map((header) => (header as HTMLElement).innerText.trim()),
		}));
		const colWidths = await page.locator("col").evaluateAll((columns) => ({
			declared: columns.map((column) => (column as HTMLTableColElement).style.width),
			computed: columns.map((column) => Number.parseFloat(getComputedStyle(column).width)),
		}));
		const cellBoxes = await page.locator("thead th").evaluateAll((headers) =>
			headers.map((header) => Math.round(header.getBoundingClientRect().width)),
		);

		expect(headerText.raw).toEqual(["Item", "Status", "PriorityPriority", "NotesNotes"]);
		expect(headerText.visible).toEqual(["Item", "Status", "Priority", "Notes"]);
		expect(colWidths.declared).toEqual(["182px", "134px", "130px", "350px"]);
		expect(colWidths.computed[3]).toBeGreaterThan(colWidths.computed[2] ?? 0);
		expect(cellBoxes[3]).toBeGreaterThan(cellBoxes[2] ?? 0);
	});

	test("keeps Live Preview handle padding split across th and wrapper", async ({page}) => {
		await page.setContent(buildDocument(`
			<div class="markdown-source-view mod-cm6">
				<div class="cm-table-widget">
					<div class="beautiful-table-scroll-container">
						<div class="table-wrapper">
							<table class="beautiful-table-native">
								<thead>
									<tr>
										<th class="mod-active-col-handle"><span class="table-cell-wrapper">Name</span></th>
										<th><span class="table-cell-wrapper">Notes</span></th>
									</tr>
								</thead>
								<tbody><tr><td>Michael</td><td>Senior engineer</td></tr></tbody>
							</table>
						</div>
					</div>
				</div>
			</div>
		`));

		const activeHeader = page.locator("th.mod-active-col-handle");
		const wrapper = activeHeader.locator(".table-cell-wrapper");
		const scrollContainer = page.locator(".beautiful-table-scroll-container");

		await expect(activeHeader).toHaveCSS("padding-top", "0px");
		await expect(activeHeader).toHaveCSS("padding-right", "0px");
		await expect(activeHeader).toHaveCSS("padding-bottom", "0px");
		await expect(activeHeader).toHaveCSS("padding-left", "0px");
		await expect(wrapper).toHaveCSS("padding-top", "12px");
		await expect(wrapper).toHaveCSS("padding-right", "16px");
		expect(await scrollContainer.evaluate((element) => element.firstElementChild?.className)).toBe("table-wrapper");
	});

	test("keeps wide tables scrollable without moving table-wrapper away from the table", async ({page}) => {
		await page.setContent(buildDocument(`
			<div class="markdown-source-view mod-cm6">
				<div class="cm-table-widget" style="width: 420px;">
					<div class="beautiful-table-scroll-container is-beautiful-table-scrollable">
						<div class="table-wrapper">
							<table class="beautiful-table-native" style="table-layout: fixed; width: 920px; min-width: 920px; max-width: none;">
								<colgroup data-beautiful-generated="true">
									<col style="width: 160px">
									<col style="width: 180px">
									<col style="width: 360px">
									<col style="width: 220px">
								</colgroup>
								<thead>
									<tr>
										<th><span class="table-cell-wrapper">Name</span></th>
										<th><span class="table-cell-wrapper">Department</span></th>
										<th><span class="table-cell-wrapper">Long Notes</span></th>
										<th><span class="table-cell-wrapper">Owner</span></th>
									</tr>
								</thead>
								<tbody>
									<tr>
										<td>Michael</td>
										<td>R&amp;D</td>
										<td>Senior engineer, team lead, responsible for cross-functional platform work.</td>
										<td>Product Platform</td>
									</tr>
								</tbody>
							</table>
						</div>
					</div>
				</div>
			</div>
		`));

		const scrollContainer = page.locator(".beautiful-table-scroll-container");
		const tableWrapper = page.locator(".table-wrapper");
		const table = page.locator("table.beautiful-table-native");
		const metrics = await scrollContainer.evaluate((element) => ({
			clientWidth: element.clientWidth,
			scrollWidth: element.scrollWidth,
			overflowX: getComputedStyle(element).overflowX,
			overflowY: getComputedStyle(element).overflowY,
			firstChildClassName: element.firstElementChild?.className,
		}));
		const wrapperParentClass = await tableWrapper.evaluate((element) => element.parentElement?.className);
		const tableParentClass = await table.evaluate((element) => element.parentElement?.className);
		const tableWidth = await table.evaluate((element) => Math.round(element.getBoundingClientRect().width));

		expect(metrics.overflowX).toBe("auto");
		expect(metrics.overflowY).toBe("hidden");
		expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth);
		expect(metrics.firstChildClassName).toBe("table-wrapper");
		expect(wrapperParentClass).toContain("beautiful-table-scroll-container");
		expect(tableParentClass).toBe("table-wrapper");
		expect(tableWidth).toBeGreaterThan(metrics.clientWidth);
	});

	test("routes undo shortcuts to the editor after native table selection is cleared", async ({page}) => {
		await page.setContent(buildDocument(`
			<div class="markdown-source-view mod-cm6">
				<div id="fake-editor" tabindex="0" role="textbox" aria-label="fake editor">editor</div>
				<div class="cm-table-widget" tabindex="0">
					<table class="beautiful-table-native">
						<thead>
							<tr>
								<th><span class="table-cell-wrapper">Sample ID</span></th>
								<th><span class="table-cell-wrapper">浓度 (ng/μl)</span></th>
								<th><span class="table-cell-wrapper">RNA 加样量 (μl)</span></th>
								<th><span class="table-cell-wrapper">无酶水 (μl)</span></th>
								<th><span class="table-cell-wrapper">5X RT Mix (μl)</span></th>
								<th><span class="table-cell-wrapper">gDNA Clean Mix (μl)</span></th>
								<th><span class="table-cell-wrapper">总体积 (μl)</span></th>
							</tr>
						</thead>
						<tbody>
							<tr>
								<td>0H-1</td>
								<td>156.6</td>
								<td>6.4</td>
								<td>7.6</td>
								<td>4.0</td>
								<td>2.0</td>
								<td>20.0</td>
							</tr>
						</tbody>
					</table>
				</div>
			</div>
			<script>
				window.undoHarness = {
					source: "order-0",
					history: [],
					routeLog: [],
					nativeTableSelectionActive: false,
				};
				const editor = document.querySelector("#fake-editor");
				const widget = document.querySelector(".cm-table-widget");
				const table = document.querySelector("table");
				const markNativeSelectionActive = () => {
					window.undoHarness.nativeTableSelectionActive = true;
					widget.classList.add("is-selected", "mod-dragging");
					table.tHead.rows[0].cells[0].classList.add("mod-active-col-handle", "is-selected");
					const range = document.createRange();
					range.selectNodeContents(widget);
					window.getSelection().removeAllRanges();
					window.getSelection().addRange(range);
					widget.focus();
				};
				window.performNativeSwap = (nextSource) => {
					window.undoHarness.history.push(window.undoHarness.source);
					window.undoHarness.source = nextSource;
					markNativeSelectionActive();
				};
				window.exitNativeTableSelection = () => {
					window.undoHarness.nativeTableSelectionActive = false;
					widget.classList.remove("is-selected", "mod-dragging");
					for (const cell of table.querySelectorAll("th, td")) {
						cell.classList.remove("mod-active-col-handle", "mod-active-row-handle", "is-selected", "mod-dragging");
					}
					window.getSelection().removeAllRanges();
					editor.focus();
				};
				widget.addEventListener("keydown", (event) => {
					if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z" && window.undoHarness.nativeTableSelectionActive) {
						window.undoHarness.routeLog.push("consumed-by-native-table");
						event.preventDefault();
						event.stopPropagation();
					}
				}, {capture: true});
				editor.addEventListener("keydown", (event) => {
					if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
						window.undoHarness.routeLog.push("editor-undo");
						event.preventDefault();
						const previous = window.undoHarness.history.pop();
						if (previous !== undefined) {
							window.undoHarness.source = previous;
						}
					}
				});
			</script>
		`));

		for (let index = 1; index <= 5; index += 1) {
			await page.evaluate((nextSource) => window.performNativeSwap(nextSource), `order-${index}`);
			await page.evaluate(() => window.exitNativeTableSelection());
		}

		await expect(page.locator("#fake-editor")).toBeFocused();
		await page.keyboard.press("Meta+Z");
		const routedUndo = await page.evaluate(() => ({
			activeElementId: document.activeElement?.id,
			source: window.undoHarness.source,
			routeLog: window.undoHarness.routeLog,
			nativeTableSelectionActive: window.undoHarness.nativeTableSelectionActive,
			widgetSelected: document.querySelector(".cm-table-widget")?.classList.contains("is-selected"),
			domSelectionRangeCount: window.getSelection()?.rangeCount,
		}));

		expect(routedUndo).toEqual({
			activeElementId: "fake-editor",
			source: "order-4",
			routeLog: ["editor-undo"],
			nativeTableSelectionActive: false,
			widgetSelected: false,
			domSelectionRangeCount: 0,
		});

		await page.evaluate(() => {
			window.undoHarness.source = "order-5";
			window.undoHarness.history = ["order-4"];
			window.undoHarness.routeLog = [];
			window.performNativeSwap("order-6");
		});
		await expect(page.locator(".cm-table-widget")).toBeFocused();
		await page.keyboard.press("Meta+Z");
		const consumedUndo = await page.evaluate(() => ({
			source: window.undoHarness.source,
			routeLog: window.undoHarness.routeLog,
			nativeTableSelectionActive: window.undoHarness.nativeTableSelectionActive,
		}));

		expect(consumedUndo).toEqual({
			source: "order-6",
			routeLog: ["consumed-by-native-table"],
			nativeTableSelectionActive: true,
		});
	});

	test("wraps narrow text cells while preserving fixed inline content overflow", async ({page}) => {
		const cases = [
			{
				key: "space text",
				content: "Senior engineer team lead",
			},
			{
				key: "cjk text",
				content: "这是一段比较长的中文内容",
			},
			{
				key: "long token",
				content: "Supercalifragilisticexpialidocious",
			},
			{
				key: "underscore token",
				content: "sample_name_with_many_parts",
			},
			{
				key: "math inline block",
				content: `<mjx-container class="MathJax" style="display: inline-block; min-width: 130px;">x = a_long_formula</mjx-container>`,
			},
		];

		await page.setContent(buildDocument(`
			<div class="markdown-source-view mod-cm6">
				<div class="cm-table-widget">
					<table class="beautiful-table-native is-beautiful-compact" style="table-layout: fixed; width: ${cases.length * 72}px; min-width: ${cases.length * 72}px; max-width: none;">
						<colgroup data-beautiful-generated="true">
							${cases.map(() => `<col style="width: 72px">`).join("")}
						</colgroup>
						<thead>
							<tr>
								${cases.map(({key}) => `<th><span class="table-cell-wrapper">${key}</span></th>`).join("")}
							</tr>
						</thead>
						<tbody>
							<tr>
								${cases.map(({content}) => `<td><span class="table-cell-wrapper">${content}</span></td>`).join("")}
							</tr>
						</tbody>
					</table>
				</div>
			</div>
		`));

		const metrics = await page.locator("tbody td").evaluateAll((cells) =>
			cells.map((cell, index) => {
				const wrapper = cell.querySelector<HTMLElement>(".table-cell-wrapper");
				const target = wrapper ?? cell;
				const header = cell.closest("table")?.querySelectorAll("th")[index];
				const cellRect = cell.getBoundingClientRect();
				const targetRect = target.getBoundingClientRect();
				return {
					key: header?.textContent?.trim(),
					cellWidth: Math.round(cellRect.width),
					contentWidth: Math.round(targetRect.width),
					contentHeight: Math.round(targetRect.height),
					rightOverflowPx: Math.max(0, Math.round(targetRect.right - cellRect.right)),
					wraps: targetRect.height > 24,
					overflows: targetRect.right > cellRect.right + 1,
				};
			}),
		);

		expect(metrics).toEqual([
			expect.objectContaining({
				key: "space text",
				wraps: true,
				overflows: false,
			}),
			expect.objectContaining({
				key: "cjk text",
				wraps: true,
				overflows: false,
			}),
			expect.objectContaining({
				key: "long token",
				wraps: true,
				overflows: false,
			}),
			expect.objectContaining({
				key: "underscore token",
				wraps: true,
				overflows: false,
			}),
			expect.objectContaining({
				key: "math inline block",
				wraps: false,
				overflows: true,
			}),
		]);
		expect(
			metrics.filter((metric) => metric.overflows).map((metric) => metric.key),
		).toEqual(["math inline block"]);
	});

	test("wraps live-preview cell editor text inside narrow table cells", async ({page}) => {
		await page.setContent(buildDocument(`
			<style>
				.cm-editor { display: flex; }
				.cm-scroller { display: flex; overflow-x: auto; overflow-y: hidden; width: 100%; }
				.cm-content { display: block; width: max-content; }
				.cm-line { white-space: break-spaces; overflow-wrap: normal; word-break: normal; }
			</style>
			<div class="markdown-source-view mod-cm6">
				<div class="cm-table-widget">
					<table class="beautiful-table-native is-beautiful-compact" style="table-layout: fixed; width: 72px; min-width: 72px; max-width: none;">
						<colgroup data-beautiful-generated="true">
							<col style="width: 72px">
						</colgroup>
						<tbody>
							<tr>
								<td>
									<div class="table-cell-wrapper">
										<div class="cm-s-obsidian mod-cm6 node-insert-event is-live-preview">
											<div class="cm-editor">
												<div class="cm-scroller">
													<div class="cm-content cm-lineWrapping">
														<div class="cm-active cm-line">Supercalifragilisticexpialidocious</div>
													</div>
												</div>
											</div>
										</div>
									</div>
								</td>
							</tr>
						</tbody>
					</table>
				</div>
			</div>
		`));

		const metrics = await page.locator(".table-cell-wrapper .cm-scroller").evaluate((scroller) => {
			const line = scroller.querySelector<HTMLElement>(".cm-line");
			const lineRect = line?.getBoundingClientRect();
			const lineStyle = line ? getComputedStyle(line) : null;
			return {
				scrollerClientWidth: scroller.clientWidth,
				scrollerScrollWidth: scroller.scrollWidth,
				lineWidth: Math.round(lineRect?.width ?? 0),
				lineHeight: Math.round(lineRect?.height ?? 0),
				lineOverflowWrap: lineStyle?.overflowWrap,
				lineWhiteSpace: lineStyle?.whiteSpace,
				clipped: scroller.scrollWidth > scroller.clientWidth,
			};
		});

		expect(metrics).toEqual(
			expect.objectContaining({
				lineOverflowWrap: "anywhere",
				lineWhiteSpace: "break-spaces",
				clipped: false,
			}),
		);
		expect(metrics.lineHeight).toBeGreaterThan(24);
		expect(metrics.lineWidth).toBeLessThanOrEqual(metrics.scrollerClientWidth);
	});

	test("keeps responsive image reset widths useful and stable", async ({page}) => {
		const imageSource =
			"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='960' height='420' viewBox='0 0 960 420'%3E%3Cdefs%3E%3ClinearGradient id='sky' x1='0' x2='1' y1='0' y2='1'%3E%3Cstop stop-color='%238ec5ff'/%3E%3Cstop offset='1' stop-color='%23f9d29d'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='960' height='420' fill='url(%23sky)'/%3E%3Ccircle cx='780' cy='90' r='52' fill='%23fff3bf'/%3E%3Cpath d='M0 290 C190 230 330 350 510 280 C690 210 780 300 960 235 L960 420 L0 420 Z' fill='%233b82f6' fill-opacity='0.7'/%3E%3Cpath d='M0 335 C170 305 330 365 520 330 C710 295 810 350 960 315 L960 420 L0 420 Z' fill='%231e40af' fill-opacity='0.55'/%3E%3C/svg%3E";

		await page.setContent(buildDocument(`
			<style>
				#responsive-image-reset .cm-content { width: 640px; }
				#responsive-image-reset .cm-table-widget { width: 640px; }
				#responsive-image-reset img { max-width: 100%; height: auto; }
			</style>
			<div id="responsive-image-reset" class="markdown-source-view mod-cm6">
				<div class="cm-content">
					<div class="cm-table-widget markdown-rendered">
						<table class="beautiful-table-native">
							<thead>
								<tr>
									<th><span class="table-cell-wrapper">A1</span></th>
									<th><span class="table-cell-wrapper">B1</span></th>
									<th><span class="table-cell-wrapper"></span></th>
								</tr>
							</thead>
							<tbody>
								<tr>
									<td><span class="table-cell-wrapper"></span></td>
									<td><span class="table-cell-wrapper"><img alt="描述" src="${imageSource}"></span></td>
									<td><span class="table-cell-wrapper"></span></td>
								</tr>
								<tr>
									<td><span class="table-cell-wrapper"></span></td>
									<td><span class="table-cell-wrapper"></span></td>
									<td><span class="table-cell-wrapper"></span></td>
								</tr>
							</tbody>
						</table>
					</div>
				</div>
			</div>
		`));
		await page.addScriptTag({content: columnWidthBundle});

		const resetMetrics = await page.locator("#responsive-image-reset table").evaluate((table) => {
			const columnWidthApi = (window as unknown as {
				BeautifulTableColumnWidths: {
					buildBestFitColumnWidths: (tableElement: HTMLTableElement) => string[];
				};
			}).BeautifulTableColumnWidths;
			const tableElement = table as HTMLTableElement;
			const parseWidths = (widths: string[]) =>
				widths.map((width) => Number.parseFloat(width));
			const applyWidths = (widths: string[]) => {
				tableElement.querySelector("colgroup")?.remove();
				const colgroup = document.createElement("colgroup");
				colgroup.dataset.beautifulGenerated = "true";
				for (const width of widths) {
					const column = document.createElement("col");
					column.style.width = width;
					colgroup.append(column);
				}
				tableElement.prepend(colgroup);
				const totalWidth = parseWidths(widths).reduce((total, width) => total + width, 0);
				tableElement.style.tableLayout = "fixed";
				tableElement.style.width = `${totalWidth}px`;
				tableElement.style.minWidth = `${totalWidth}px`;
				tableElement.style.maxWidth = "none";
			};

			const firstWidths = columnWidthApi.buildBestFitColumnWidths(tableElement);
			applyWidths(firstWidths);
			const secondWidths = columnWidthApi.buildBestFitColumnWidths(tableElement);
			applyWidths(secondWidths);
			const image = tableElement.querySelector("img") as HTMLImageElement;
			const cells = Array.from(tableElement.tHead?.rows[0]?.cells ?? []);

			return {
				firstWidths: parseWidths(firstWidths),
				secondWidths: parseWidths(secondWidths),
				headerCellWidths: cells.map((cell) =>
					Math.round(cell.getBoundingClientRect().width),
				),
				imageWidth: Math.round(image.getBoundingClientRect().width),
				tableWidth: Math.round(tableElement.getBoundingClientRect().width),
			};
		});

		expect(resetMetrics.secondWidths).toEqual(resetMetrics.firstWidths);
		expect(resetMetrics.firstWidths[1]).toBeGreaterThan(150);
		expect(resetMetrics.firstWidths[1]).toBeLessThan(230);
		expect(resetMetrics.firstWidths[1]).toBeGreaterThan(resetMetrics.firstWidths[0] ?? 0);
		expect(resetMetrics.firstWidths[1]).toBeGreaterThan(resetMetrics.firstWidths[2] ?? 0);
		expect(resetMetrics.imageWidth).toBeLessThanOrEqual(resetMetrics.headerCellWidths[1] ?? 0);
	});

	test("keeps mobile sidebar settings visually separated from the background", async ({page}) => {
		await page.setViewportSize({width: 834, height: 1194});
		await page.setContent(buildDocument(`
			<style>
				:root {
					--background-primary: #ffffff;
					--background-secondary: #ffffff;
					--background-modifier-border: #e5e7eb;
					--text-normal: #1f2329;
					--text-muted: #6b7280;
					--interactive-accent: #3370ff;
				}
				body { margin: 0; background: var(--background-primary); }
				.setting-item {
					display: flex;
					align-items: center;
					justify-content: space-between;
					gap: 12px;
				}
				.setting-item-info { flex: 1 1 auto; min-width: 0; }
				.setting-item-control { display: flex; align-items: center; gap: 8px; }
				.setting-item-name { color: var(--text-normal); font-size: 15px; }
				.setting-item-description { color: var(--text-muted); font-size: 13px; }
			</style>
			<div class="beautiful-table-sidebar">
				<div class="beautiful-table-sidebar-header">
					<h3>Table Style</h3>
					<p class="beautiful-table-sidebar-meta">Beautiful Table Demo.md · Table 1</p>
				</div>
				<div class="setting-item beautiful-table-sidebar-table-style-toggle">
					<div class="setting-item-info">
						<div class="setting-item-name">Use first row as header</div>
						<div class="setting-item-description">When disabled, the first row uses normal cells.</div>
					</div>
					<div class="setting-item-control"><input type="checkbox" checked></div>
				</div>
				<div class="setting-item beautiful-table-sidebar-table-style-toggle">
					<div class="setting-item-info">
						<div class="setting-item-name">Use first column as header</div>
						<div class="setting-item-description">When enabled, the first column uses header styling.</div>
					</div>
					<div class="setting-item-control"><input type="checkbox"></div>
				</div>
			</div>
		`));

		const metrics = await page.locator(".beautiful-table-sidebar .setting-item").evaluateAll((items) =>
			items.map((item) => {
				const style = getComputedStyle(item as HTMLElement);
				return {
					backgroundColor: style.backgroundColor,
					borderTopWidth: style.borderTopWidth,
					borderTopStyle: style.borderTopStyle,
					borderRadius: style.borderRadius,
					boxShadow: style.boxShadow,
					paddingLeft: style.paddingLeft,
				};
			}),
		);

		expect(metrics).toEqual([
			expect.objectContaining({
				backgroundColor: expect.any(String),
				borderTopWidth: "1px",
				borderTopStyle: "solid",
				borderRadius: "10px",
				paddingLeft: "14px",
			}),
			expect.objectContaining({
				backgroundColor: expect.any(String),
				borderTopWidth: "1px",
				borderTopStyle: "solid",
				borderRadius: "10px",
				paddingLeft: "14px",
			}),
		]);
		expect(
			metrics.every(
				(metric) =>
					metric.backgroundColor !== "rgba(0, 0, 0, 0)" &&
					metric.boxShadow !== "none",
			),
		).toBe(true);
	});
});
