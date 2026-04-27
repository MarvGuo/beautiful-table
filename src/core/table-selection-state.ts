import {TableBinding, TableSelection} from "../styles/table-style";

const COLUMN_SELECTION_PRESERVE_MS = 220;

export class BeautifulTableSelectionState {
	private selectedTable: TableSelection | null = null;
	private selectedTableElement: HTMLTableElement | null = null;
	private selectedTableColumnIndex: number | null = null;
	private selectedTableColumnTouchedAt = 0;
	private selectedTableSidebarToken: number | null = null;
	private nextSelectedTableSidebarToken = 1;
	private selectedTableValidationFrame: number | null = null;

	onunload(): void {
		if (this.selectedTableValidationFrame !== null) {
			window.cancelAnimationFrame(this.selectedTableValidationFrame);
			this.selectedTableValidationFrame = null;
		}
	}

	getSelectedTable(): TableSelection | null {
		return this.selectedTable;
	}

	getSelectedTableElement(): HTMLTableElement | null {
		return this.selectedTableElement;
	}

	getSelectedTableSidebarToken(): number | null {
		return this.selectedTableSidebarToken;
	}

	getSelectedTableColumnIndex(): number | null {
		return this.selectedTableColumnIndex;
	}

	shouldPreserveSelectedColumnHighlight(): boolean {
		return (
			this.selectedTableColumnIndex !== null &&
			Date.now() - this.selectedTableColumnTouchedAt < COLUMN_SELECTION_PRESERVE_MS
		);
	}

	select(
		selection: TableSelection,
		element: HTMLTableElement | null,
	): {selectionChanged: boolean} {
		const previousSelection = this.selectedTable;
		const selectionChanged = this.hasSelectionChanged(previousSelection, selection);
		this.selectedTable = selection;
		this.selectedTableElement = element;

		if (selectionChanged) {
			this.setSelectedTableColumnIndex(null);
		}

		if (selectionChanged || this.selectedTableSidebarToken === null) {
			this.selectedTableSidebarToken = this.nextSelectedTableSidebarToken;
			this.nextSelectedTableSidebarToken += 1;
		}

		return {selectionChanged};
	}

	syncSelectedTableFromBinding(
		binding: TableBinding,
	): {matchesCurrentBinding: boolean; hasChanged: boolean} {
		if (!this.selectedTable) {
			return {
				matchesCurrentBinding: false,
				hasChanged: false,
			};
		}

		const matchesCurrentBinding =
			binding.element === this.selectedTableElement ||
			(binding.filePath === this.selectedTable.filePath &&
				binding.stableId === this.selectedTable.stableId) ||
			binding.key === this.selectedTable.key;

		if (!matchesCurrentBinding) {
			return {
				matchesCurrentBinding: false,
				hasChanged: false,
			};
		}

		const nextSelection: TableSelection = {
			stableId: binding.stableId,
			key: binding.key,
			filePath: binding.filePath,
			tableIndex: binding.tableIndex,
			lineStart: binding.lineStart,
			columnCount: binding.columnCount,
		};
		const hasChanged =
			this.selectedTable.stableId !== nextSelection.stableId ||
			this.selectedTable.filePath !== nextSelection.filePath ||
			this.selectedTable.columnCount !== nextSelection.columnCount;

		this.selectedTable = nextSelection;
		this.selectedTableElement = binding.element;

		return {
			matchesCurrentBinding,
			hasChanged,
		};
	}

	syncSelectedColumnFromCell(cell: HTMLTableCellElement | null): boolean {
		if (!this.selectedTable || !cell) {
			return this.setSelectedTableColumnIndex(null);
		}

		const tableEl = cell.closest("table");
		if (!(tableEl instanceof HTMLTableElement)) {
			return this.setSelectedTableColumnIndex(null);
		}

		const columnIndex = cell.cellIndex;
		this.selectedTableColumnTouchedAt = Date.now();
		return this.setSelectedTableColumnIndex(columnIndex >= 0 ? columnIndex : null);
	}

	setSelectedTableElement(element: HTMLTableElement | null): void {
		this.selectedTableElement = element;
	}

	clearSelectedTableElementIfMatches(tableEl: HTMLTableElement): void {
		if (this.selectedTableElement === tableEl) {
			this.selectedTableElement = null;
		}
	}

	syncSelectedTableForFileChange(filePath: string | null): boolean {
		if (!this.selectedTable) {
			return false;
		}

		if (filePath === this.selectedTable.filePath) {
			return false;
		}

		return this.clearSelectedTable();
	}

	clearSelectedTable(): boolean {
		if (!this.selectedTable && !this.selectedTableElement) {
			return false;
		}

		if (this.selectedTableValidationFrame !== null) {
			window.cancelAnimationFrame(this.selectedTableValidationFrame);
			this.selectedTableValidationFrame = null;
		}

		this.selectedTable = null;
		this.selectedTableElement = null;
		this.selectedTableColumnIndex = null;
		this.selectedTableColumnTouchedAt = 0;
		this.selectedTableSidebarToken = null;
		return true;
	}

	requestSelectedTableValidation(
		validate: () => void,
	): void {
		if (this.selectedTableValidationFrame !== null) {
			window.cancelAnimationFrame(this.selectedTableValidationFrame);
		}

		this.selectedTableValidationFrame = window.requestAnimationFrame(() => {
			this.selectedTableValidationFrame = null;
			validate();
		});
	}

	private setSelectedTableColumnIndex(columnIndex: number | null): boolean {
		if (this.selectedTableColumnIndex === columnIndex) {
			return false;
		}

		this.selectedTableColumnIndex = columnIndex;
		if (columnIndex === null) {
			this.selectedTableColumnTouchedAt = 0;
		}

		return true;
	}

	private hasSelectionChanged(
		previousSelection: TableSelection | null,
		nextSelection: TableSelection,
	): boolean {
		return (
			!previousSelection ||
			previousSelection.stableId !== nextSelection.stableId ||
			previousSelection.filePath !== nextSelection.filePath ||
			previousSelection.columnCount !== nextSelection.columnCount
		);
	}
}
