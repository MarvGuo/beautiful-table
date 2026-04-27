export interface BeautifulTableCellData {
	text: string;
	html: string;
	align: string | null;
}

export interface BeautifulTableRowData {
	cells: BeautifulTableCellData[];
}

export interface BeautifulTableData {
	headers: BeautifulTableCellData[];
	rows: BeautifulTableRowData[];
	columnFlex: number[];
}

export class BeautifulTableRenderer {
	constructor(private readonly sourceTable: HTMLTableElement) {}

	render(): HTMLDivElement {
		const tableData = this.parseTable();
		const wrapperEl = createDiv({cls: "beautiful-table-wrapper"});
		const headerEl = wrapperEl.createDiv({cls: "beautiful-table-header"});
		const bodyEl = wrapperEl.createDiv({cls: "beautiful-table-body"});

		this.buildHeader(headerEl, tableData);
		this.buildBody(bodyEl, tableData);

		this.sourceTable.addClass("beautiful-table", "is-beautiful-source");
		this.sourceTable.setAttribute("data-beautiful-rendered", "true");
		this.sourceTable.style.display = "none";
		this.sourceTable.insertAdjacentElement("afterend", wrapperEl);

		return wrapperEl;
	}

	parseTable(): BeautifulTableData {
		const headerRows = this.sourceTable.tHead?.rows
			? Array.from(this.sourceTable.tHead.rows)
			: [];
		const bodyRows = this.sourceTable.tBodies.length > 0
			? Array.from(this.sourceTable.tBodies).flatMap((section) => Array.from(section.rows))
			: Array.from(this.sourceTable.rows).slice(headerRows.length);

		const headers = this.flattenHeaderRows(headerRows);
		const rows = bodyRows.map((row) => ({
			cells: Array.from(row.cells).map((cell) => this.parseCell(cell)),
		}));
		const columnCount = Math.max(
			headers.length,
			...rows.map((row) => row.cells.length),
			0,
		);
		const normalizedHeaders = this.padCells(headers, columnCount);
		const normalizedRows = rows.map((row) => ({
			cells: this.padCells(row.cells, columnCount),
		}));

		return {
			headers: normalizedHeaders,
			rows: normalizedRows,
			columnFlex: this.calculateColumnFlex(columnCount),
		};
	}

	private buildHeader(headerEl: HTMLDivElement, tableData: BeautifulTableData): void {
		tableData.headers.forEach((cell, columnIndex) => {
			const headerCellEl = headerEl.createDiv({cls: "beautiful-table-header-cell"});
			headerCellEl.dataset.columnIndex = columnIndex.toString();
			this.applyColumnFlex(headerCellEl, tableData.columnFlex[columnIndex] ?? 1);

			const labelEl = headerCellEl.createSpan({cls: "beautiful-table-header-label"});
			labelEl.innerHTML = cell.html || cell.text;

			const actionsEl = headerCellEl.createDiv({cls: "beautiful-table-header-actions"});

			const sortButtonEl = actionsEl.createEl("button", {
				cls: "beautiful-table-header-action is-sort",
				attr: {
					"aria-label": "Sort column",
					type: "button",
				},
			});
			sortButtonEl.createSpan({
				cls: "beautiful-table-header-action-icon",
				text: "↕",
			});

			const filterButtonEl = actionsEl.createEl("button", {
				cls: "beautiful-table-header-action is-filter",
				attr: {
					"aria-label": "Filter column",
					type: "button",
				},
			});
			filterButtonEl.createSpan({
				cls: "beautiful-table-header-action-icon",
				text: "⏷",
			});
		});
	}

	private buildBody(bodyEl: HTMLDivElement, tableData: BeautifulTableData): void {
		tableData.rows.forEach((row, rowIndex) => {
			const rowEl = bodyEl.createDiv({cls: "beautiful-table-row"});
			rowEl.dataset.rowIndex = rowIndex.toString();
			rowEl.dataset.sourceIndex = rowIndex.toString();

			row.cells.forEach((cell, columnIndex) => {
				const cellEl = rowEl.createDiv({cls: "beautiful-table-cell"});
				cellEl.dataset.columnIndex = columnIndex.toString();
				this.applyColumnFlex(cellEl, tableData.columnFlex[columnIndex] ?? 1);

				if (cell.align) {
					cellEl.setAttribute("data-align", cell.align);
				}

				const cellContentEl = cellEl.createDiv({cls: "beautiful-table-cell-content"});
				cellContentEl.innerHTML = cell.html || cell.text;
			});
		});
	}

	private flattenHeaderRows(rows: HTMLTableRowElement[]): BeautifulTableCellData[] {
		const lastRow = rows.at(-1);

		if (!lastRow) {
			return [];
		}

		return Array.from(lastRow.cells).map((cell) => this.parseCell(cell));
	}

	private parseCell(cell: HTMLTableCellElement): BeautifulTableCellData {
		return {
			text: cell.textContent?.trim() ?? "",
			html: cell.innerHTML,
			align: cell.getAttribute("align") ?? (cell.style.textAlign || null),
		};
	}

	private padCells(
		cells: BeautifulTableCellData[],
		columnCount: number,
	): BeautifulTableCellData[] {
		const paddedCells = [...cells];

		while (paddedCells.length < columnCount) {
			paddedCells.push({
				text: "",
				html: "",
				align: null,
			});
		}

		return paddedCells;
	}

	private calculateColumnFlex(columnCount: number): number[] {
		if (columnCount === 0) {
			return [];
		}

		const measuredWidths = Array.from({length: columnCount}, (_, columnIndex) => {
			const explicitWidth = this.getExplicitColumnWidth(columnIndex);
			const renderedWidth = this.getRenderedColumnWidth(columnIndex);
			const textBasedWidth = this.getTextBasedColumnWidth(columnIndex);

			return Math.max(explicitWidth, renderedWidth, textBasedWidth, 120);
		});
		const smallestWidth = Math.min(...measuredWidths.filter((width) => width > 0));
		const baseWidth = Number.isFinite(smallestWidth) ? smallestWidth : 1;

		return measuredWidths.map((width) =>
			Number((width / Math.max(baseWidth, 1)).toFixed(3)),
		);
	}

	private getExplicitColumnWidth(columnIndex: number): number {
		const tableWidth = this.sourceTable.getBoundingClientRect().width;
		const explicitWidths = this.getCellsInColumn(columnIndex)
			.map((cell) => {
				const styleWidth = this.parseWidthValue(cell.style.width, tableWidth);
				const attributeWidth = this.parseWidthValue(
					cell.getAttribute("width"),
					tableWidth,
				);

				return Math.max(styleWidth, attributeWidth);
			})
			.filter((width) => width > 0);

		return explicitWidths.length > 0 ? Math.max(...explicitWidths) : 0;
	}

	private getRenderedColumnWidth(columnIndex: number): number {
		const widths = this.getCellsInColumn(columnIndex)
			.map((cell) => Math.round(cell.getBoundingClientRect().width))
			.filter((width) => width > 0);

		return widths.length > 0 ? Math.max(...widths) : 0;
	}

	private getTextBasedColumnWidth(columnIndex: number): number {
		const estimatedWidths = this.getCellsInColumn(columnIndex)
			.map((cell) => {
				const length = cell.textContent?.trim().length ?? 0;
				return 48 + length * 7;
			})
			.filter((width) => width > 0);

		return estimatedWidths.length > 0 ? Math.max(...estimatedWidths) : 0;
	}

	private getCellsInColumn(columnIndex: number): HTMLTableCellElement[] {
		const selector = `tr > *:nth-child(${columnIndex + 1})`;

		return Array.from(this.sourceTable.querySelectorAll(selector)).filter(
			(cell): cell is HTMLTableCellElement =>
				cell instanceof HTMLTableCellElement,
		);
	}

	private parseWidthValue(rawValue: string | null, tableWidth: number): number {
		if (!rawValue) {
			return 0;
		}

		const trimmedValue = rawValue.trim();

		if (trimmedValue.endsWith("%")) {
			const percentage = Number.parseFloat(trimmedValue);
			return Number.isFinite(percentage) ? (tableWidth * percentage) / 100 : 0;
		}

		const parsedValue = Number.parseFloat(trimmedValue);
		return Number.isFinite(parsedValue) ? parsedValue : 0;
	}

	private applyColumnFlex(element: HTMLElement, flexValue: number): void {
		element.style.flex = `${flexValue} 1 0`;
		element.style.setProperty("--beautiful-column-flex", flexValue.toString());
	}
}
