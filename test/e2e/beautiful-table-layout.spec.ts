import {expect, test} from "@playwright/test";
import {readFile} from "node:fs/promises";
import {join} from "node:path";

let beautifulTableCss = "";

test.beforeAll(async () => {
	beautifulTableCss = await readFile(join(process.cwd(), "styles.css"), "utf8");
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
			firstChildClassName: element.firstElementChild?.className,
		}));
		const wrapperParentClass = await tableWrapper.evaluate((element) => element.parentElement?.className);
		const tableParentClass = await table.evaluate((element) => element.parentElement?.className);
		const tableWidth = await table.evaluate((element) => Math.round(element.getBoundingClientRect().width));

		expect(metrics.overflowX).toBe("auto");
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
});
