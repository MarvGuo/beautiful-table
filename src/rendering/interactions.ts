import {Component} from "obsidian";

type SortState = "none" | "ascending" | "descending";

export class BeautifulTableInteractions {
	private selectedCell: HTMLElement | null = null;

	constructor(
		private readonly owner: Component,
		private readonly wrapperEl: HTMLElement,
	) {}

	bind(): void {
		this.bindHeaderInteractions();
		this.bindRowInteractions();
		this.bindCellInteractions();
		this.applyZebraStripes();
	}

	destroy(): void {
		this.selectedCell = null;
	}

	private bindHeaderInteractions(): void {
		const headerCells = Array.from(
			this.wrapperEl.querySelectorAll<HTMLElement>(".beautiful-table-header-cell"),
		);

		headerCells.forEach((headerCell) => {
			const columnIndex = Number.parseInt(
				headerCell.dataset.columnIndex ?? "-1",
				10,
			);

			this.owner.registerDomEvent(headerCell, "mouseenter", () => {
				headerCell.addClass("is-hovered");
			});

			this.owner.registerDomEvent(headerCell, "mouseleave", () => {
				headerCell.removeClass("is-hovered");
			});

			const sortButton = headerCell.querySelector<HTMLButtonElement>(
				".beautiful-table-header-action.is-sort",
			);
			if (sortButton) {
				this.owner.registerDomEvent(sortButton, "click", (event) => {
					event.preventDefault();
					event.stopPropagation();

					const nextState = this.getNextSortState(
						(headerCell.dataset.sortState as SortState | undefined) ?? "none",
					);
					this.applySortState(columnIndex, headerCell, nextState);
				});
			}

			const filterButton = headerCell.querySelector<HTMLButtonElement>(
				".beautiful-table-header-action.is-filter",
			);
			if (filterButton) {
				this.owner.registerDomEvent(filterButton, "click", (event) => {
					event.preventDefault();
					event.stopPropagation();

					const isActive = !filterButton.hasClass("is-active");
					filterButton.toggleClass("is-active", isActive);
					headerCell.toggleClass("is-filter-enabled", isActive);
					this.toggleColumnFilterHighlight(columnIndex, isActive);
				});
			}
		});
	}

	private bindRowInteractions(): void {
		const rows = Array.from(
			this.wrapperEl.querySelectorAll<HTMLElement>(".beautiful-table-row"),
		);

		rows.forEach((row) => {
			this.owner.registerDomEvent(row, "mouseenter", () => {
				row.addClass("is-row-hovered");
			});

			this.owner.registerDomEvent(row, "mouseleave", () => {
				row.removeClass("is-row-hovered");
			});
		});
	}

	private bindCellInteractions(): void {
		const cells = Array.from(
			this.wrapperEl.querySelectorAll<HTMLElement>(".beautiful-table-cell"),
		);

		cells.forEach((cell) => {
			this.owner.registerDomEvent(cell, "click", () => {
				if (this.selectedCell && this.selectedCell !== cell) {
					this.selectedCell.removeClass("is-selected");
				}

				cell.addClass("is-selected");
				this.selectedCell = cell;
			});
		});
	}

	private applyZebraStripes(): void {
		const rows = this.getRows();

		rows.forEach((row, index) => {
			row.toggleClass("is-zebra", index % 2 === 1);
		});
	}

	private getNextSortState(currentState: SortState): SortState {
		if (currentState === "none") {
			return "ascending";
		}

		if (currentState === "ascending") {
			return "descending";
		}

		return "none";
	}

	private applySortState(
		columnIndex: number,
		activeHeaderCell: HTMLElement,
		nextState: SortState,
	): void {
		const headerCells = Array.from(
			this.wrapperEl.querySelectorAll<HTMLElement>(".beautiful-table-header-cell"),
		);

		headerCells.forEach((headerCell) => {
			const isActive = headerCell === activeHeaderCell;
			headerCell.dataset.sortState = isActive ? nextState : "none";
			headerCell.toggleClass("is-sorted", isActive && nextState !== "none");
			headerCell.removeClass("is-sort-ascending", "is-sort-descending");

			const button = headerCell.querySelector<HTMLElement>(
				".beautiful-table-header-action.is-sort",
			);
			if (button) {
				button.toggleClass("is-active", isActive && nextState !== "none");
			}

			if (isActive && nextState === "ascending") {
				headerCell.addClass("is-sort-ascending");
			}

			if (isActive && nextState === "descending") {
				headerCell.addClass("is-sort-descending");
			}
		});

		this.sortRows(columnIndex, nextState);
	}

	private sortRows(columnIndex: number, sortState: SortState): void {
		const body = this.wrapperEl.querySelector<HTMLElement>(".beautiful-table-body");
		if (!body) {
			return;
		}

		const rows = this.getRows();
		const sortedRows = [...rows].sort((leftRow, rightRow) => {
			if (sortState === "none") {
				return this.getSourceIndex(leftRow) - this.getSourceIndex(rightRow);
			}

			const leftValue = this.getCellSortValue(leftRow, columnIndex);
			const rightValue = this.getCellSortValue(rightRow, columnIndex);
			const comparison = leftValue.localeCompare(rightValue, undefined, {
				numeric: true,
				sensitivity: "base",
			});

			return sortState === "ascending" ? comparison : comparison * -1;
		});

		sortedRows.forEach((row) => body.appendChild(row));
		this.applyZebraStripes();
	}

	private toggleColumnFilterHighlight(columnIndex: number, isActive: boolean): void {
		const bodyRows = this.getRows();

		bodyRows.forEach((row) => {
			const cell = row.querySelector<HTMLElement>(
				`.beautiful-table-cell[data-column-index="${columnIndex}"]`,
			);
			cell?.toggleClass("is-filter-target", isActive);
		});
	}

	private getRows(): HTMLElement[] {
		return Array.from(
			this.wrapperEl.querySelectorAll<HTMLElement>(".beautiful-table-row"),
		);
	}

	private getSourceIndex(row: HTMLElement): number {
		return Number.parseInt(row.dataset.sourceIndex ?? "0", 10);
	}

	private getCellSortValue(row: HTMLElement, columnIndex: number): string {
		const cell = row.querySelector<HTMLElement>(
			`.beautiful-table-cell[data-column-index="${columnIndex}"]`,
		);

		return cell?.textContent?.trim() ?? "";
	}
}
