import {migrateRuntimeStyleToStableId} from "../identity/table-identity-migration";
import {normalizeTableIdentityRecord} from "../identity/table-identity-types";
import {PluginLanguage, translate} from "../shared/i18n";
import {DEFAULT_SETTINGS, MyPluginSettings} from "../plugin/settings";
import {
	buildDefaultColumnAlignment,
	getColumnWidthInputValue as formatColumnWidthInputValue,
	MIN_COLUMN_WIDTH,
	normalizeColumnWidth,
	normalizeTableStyle,
	TableAlignmentOption,
	TableColumnAlignment,
	TableSelection,
	TableStyleData,
} from "../styles/table-style";
import {
	arraysEqual,
	moveColumnArray,
	remapColumnArray,
} from "./table-controller-utils";

const COLUMN_WIDTH_STEP = 10;

export interface BeautifulTableStyleStoreHost {
	loadData(): Promise<unknown>;
	saveData(data: unknown): Promise<void>;
}

export class BeautifulTableStyleStore {
	settings: MyPluginSettings = DEFAULT_SETTINGS;
	private readonly autoMeasuredColumnWidthsByStableId = new Map<string, string[]>();
	private readonly autoColumnWidthSyncLockedByColumnOrderStableIds = new Set<string>();

	constructor(private readonly host: BeautifulTableStyleStoreHost) {}

	async loadSettings(): Promise<void> {
		const loadedSettings = (await this.host.loadData()) as Partial<MyPluginSettings> | null;
		this.settings = {
			language: loadedSettings?.language ?? DEFAULT_SETTINGS.language,
			enableTableMathOptimization:
				loadedSettings?.enableTableMathOptimization ??
				DEFAULT_SETTINGS.enableTableMathOptimization,
			enableDebugLogging:
				loadedSettings?.enableDebugLogging ??
				DEFAULT_SETTINGS.enableDebugLogging,
			defaultStyle: normalizeTableStyle({
				...DEFAULT_SETTINGS.defaultStyle,
				...loadedSettings?.defaultStyle,
			}),
			tableStyles: Object.fromEntries(
				Object.entries(loadedSettings?.tableStyles ?? {}).map(([key, style]) => [
					key,
					normalizeTableStyle(style),
				]),
			),
			tableStylesById: Object.fromEntries(
				Object.entries(loadedSettings?.tableStylesById ?? {}).map(([key, style]) => [
					key,
					normalizeTableStyle(style),
				]),
			),
			tableIdentityRecords: Array.isArray(loadedSettings?.tableIdentityRecords)
				? loadedSettings.tableIdentityRecords
					.map((record) => normalizeTableIdentityRecord(record))
					.filter((record): record is NonNullable<typeof record> => !!record)
				: [],
		};
	}

	async saveSettings(): Promise<void> {
		await this.host.saveData(this.settings);
	}

	getLanguage(): PluginLanguage {
		return this.settings.language;
	}

	t(
		key: Parameters<typeof translate>[1],
		vars?: Record<string, string | number>,
	): string {
		return translate(this.getLanguage(), key, vars);
	}

	getResolvedStyle(stableId: string): TableStyleData {
		return normalizeTableStyle({
			...this.settings.defaultStyle,
			...this.settings.tableStylesById[stableId],
		});
	}

	hasStyleState(stableId: string): boolean {
		return Object.prototype.hasOwnProperty.call(this.settings.tableStylesById, stableId);
	}

	hasLegacyStyleState(runtimeKey: string): boolean {
		return Object.prototype.hasOwnProperty.call(this.settings.tableStyles, runtimeKey);
	}

	migrateTableStyleKey(
		runtimeKey: string,
		compatibleRuntimeKeys: string[],
	): boolean {
		if (this.hasLegacyStyleState(runtimeKey) || this.hasStyleState(runtimeKey)) {
			return false;
		}

		const sourceKey = compatibleRuntimeKeys.find(
			(compatibleRuntimeKey) =>
				compatibleRuntimeKey !== runtimeKey &&
				this.hasLegacyStyleState(compatibleRuntimeKey),
		);
		if (!sourceKey) {
			return false;
		}

		this.settings.tableStyles[runtimeKey] = normalizeTableStyle({
			...this.settings.defaultStyle,
			...this.settings.tableStyles[sourceKey],
		});
		delete this.settings.tableStyles[sourceKey];
		return true;
	}

	migrateRuntimeStyleToStableId(
		stableId: string,
		runtimeKeys: string[],
	): boolean {
		return migrateRuntimeStyleToStableId(this.settings, stableId, runtimeKeys);
	}

	updateTableStyleState(
		stableId: string,
		patch: Partial<TableStyleData>,
	): void {
		this.settings.tableStylesById[stableId] = normalizeTableStyle({
			...this.settings.defaultStyle,
			...this.settings.tableStylesById[stableId],
			...patch,
		});
	}

	updateColumnWidthState(
		stableId: string,
		columnIndex: number,
		width: string,
	): void {
		const style = this.getResolvedStyle(stableId);
		const nextWidths = [...style.columnWidths];
		nextWidths[columnIndex] = normalizeColumnWidth(width);
		this.updateTableStyleState(stableId, {columnWidths: nextWidths});
	}

	adjustColumnWidthState(
		stableId: string,
		columnIndex: number,
		direction: "increase" | "decrease",
	): void {
		const currentWidth = Number.parseInt(
			this.getColumnWidthInputValue(stableId, columnIndex),
			10,
		);
		const baseWidth = Number.isFinite(currentWidth)
			? currentWidth
			: MIN_COLUMN_WIDTH;
		const nextWidth = direction === "increase"
			? baseWidth + COLUMN_WIDTH_STEP
			: Math.max(MIN_COLUMN_WIDTH, baseWidth - COLUMN_WIDTH_STEP);

		this.updateColumnWidthState(stableId, columnIndex, nextWidth.toString());
	}

	getColumnWidthInputValue(stableId: string, columnIndex: number): string {
		const style = this.getResolvedStyle(stableId);
		const savedWidth = formatColumnWidthInputValue(style.columnWidths[columnIndex]);
		if (savedWidth) {
			return savedWidth;
		}

		return this.hasStyleState(stableId)
			? MIN_COLUMN_WIDTH.toString()
			: "";
	}

	updateColumnAlignmentState(
		stableId: string,
		columnIndex: number,
		option: TableAlignmentOption | null,
	): void {
		const style = this.getResolvedStyle(stableId);
		const nextAlignments = [...style.columnAlignments];
		const currentAlignment: TableColumnAlignment =
			nextAlignments[columnIndex] ?? buildDefaultColumnAlignment();

		if (option === null) {
			nextAlignments[columnIndex] = buildDefaultColumnAlignment();
		} else if (option === "left" || option === "center" || option === "right") {
			nextAlignments[columnIndex] = {
				...currentAlignment,
				horizontal: option,
			};
		} else {
			nextAlignments[columnIndex] = {
				...currentAlignment,
				vertical: option,
			};
		}

		this.updateTableStyleState(stableId, {columnAlignments: nextAlignments});
	}

	resetTableStyleState(stableId: string, measuredWidths: string[]): void {
		const normalizedWidths = this.normalizeMeasuredColumnWidths(measuredWidths);
		this.settings.tableStylesById[stableId] = normalizeTableStyle({
			...this.settings.defaultStyle,
			columnWidths: normalizedWidths,
		});
		this.autoMeasuredColumnWidthsByStableId.set(stableId, normalizedWidths);
		this.autoColumnWidthSyncLockedByColumnOrderStableIds.delete(stableId);
	}

	async initializeColumnWidthsOnce(
		selection: TableSelection,
		measuredWidths: string[],
	): Promise<boolean> {
		if (this.hasStyleState(selection.stableId) || measuredWidths.length === 0) {
			return false;
		}

		const normalizedWidths = this.normalizeMeasuredColumnWidths(measuredWidths);
		this.settings.tableStylesById[selection.stableId] = normalizeTableStyle({
			...this.settings.defaultStyle,
			columnWidths: normalizedWidths,
		});
		this.autoMeasuredColumnWidthsByStableId.set(selection.stableId, normalizedWidths);
		this.autoColumnWidthSyncLockedByColumnOrderStableIds.delete(selection.stableId);
		await this.saveSettings();
		return true;
	}

	syncAutoColumnWidthsIfUnmodified(
		stableId: string,
		measuredWidths: string[],
	): boolean {
		if (!this.hasStyleState(stableId) || measuredWidths.length === 0) {
			return false;
		}

		const previousAutoWidths = this.autoMeasuredColumnWidthsByStableId.get(stableId);
		if (!previousAutoWidths) {
			return false;
		}

		if (this.autoColumnWidthSyncLockedByColumnOrderStableIds.has(stableId)) {
			return false;
		}

		const currentWidths = this.getResolvedStyle(stableId).columnWidths;
		if (!arraysEqual(currentWidths, previousAutoWidths)) {
			return false;
		}

		const normalizedMeasuredWidths = this.normalizeMeasuredColumnWidths(measuredWidths);
		const expandedMeasuredWidths = this.mergeExpandedMeasuredColumnWidths(
			previousAutoWidths,
			normalizedMeasuredWidths,
		);
		if (arraysEqual(previousAutoWidths, expandedMeasuredWidths)) {
			return false;
		}

		this.updateTableStyleState(stableId, {columnWidths: expandedMeasuredWidths});
		this.autoMeasuredColumnWidthsByStableId.set(stableId, expandedMeasuredWidths);
		return true;
	}

	moveColumnStyleState(
		stableId: string,
		columnCount: number,
		fromIndex: number,
		toIndex: number,
	): void {
		const currentStyle = this.getResolvedStyle(stableId);
		this.settings.tableStylesById[stableId] = normalizeTableStyle({
			...currentStyle,
			columnWidths: moveColumnArray(
				currentStyle.columnWidths,
				columnCount,
				fromIndex,
				toIndex,
				"",
			),
			columnAlignments: moveColumnArray(
				currentStyle.columnAlignments,
				columnCount,
				fromIndex,
				toIndex,
				buildDefaultColumnAlignment(),
			),
		});
		const autoWidths = this.autoMeasuredColumnWidthsByStableId.get(stableId);
		if (autoWidths) {
			this.autoMeasuredColumnWidthsByStableId.set(
				stableId,
				moveColumnArray(autoWidths, columnCount, fromIndex, toIndex, ""),
			);
			this.autoColumnWidthSyncLockedByColumnOrderStableIds.add(stableId);
		}
	}

	remapColumnStyleState(
		stableId: string,
		newToOldColumnIndexes: number[],
	): void {
		const currentStyle = this.getResolvedStyle(stableId);
		this.settings.tableStylesById[stableId] = normalizeTableStyle({
			...currentStyle,
			columnWidths: remapColumnArray(
				currentStyle.columnWidths,
				newToOldColumnIndexes,
				"",
			),
			columnAlignments: remapColumnArray(
				currentStyle.columnAlignments,
				newToOldColumnIndexes,
				buildDefaultColumnAlignment(),
			),
		});
		const autoWidths = this.autoMeasuredColumnWidthsByStableId.get(stableId);
		if (autoWidths) {
			this.autoMeasuredColumnWidthsByStableId.set(
				stableId,
				remapColumnArray(autoWidths, newToOldColumnIndexes, ""),
			);
			this.autoColumnWidthSyncLockedByColumnOrderStableIds.add(stableId);
		}
	}

	private normalizeMeasuredColumnWidths(measuredWidths: string[]): string[] {
		return measuredWidths.map((width) => normalizeColumnWidth(width));
	}

	private mergeExpandedMeasuredColumnWidths(
		previousAutoWidths: string[],
		measuredWidths: string[],
	): string[] {
		const columnCount = Math.max(previousAutoWidths.length, measuredWidths.length);

		return Array.from({length: columnCount}, (_, columnIndex) => {
			const previousWidth = normalizeColumnWidth(previousAutoWidths[columnIndex]);
			const measuredWidth = normalizeColumnWidth(measuredWidths[columnIndex]);

			if (!previousWidth) {
				return measuredWidth;
			}

			if (!measuredWidth) {
				return previousWidth;
			}

			return this.getColumnWidthPixels(measuredWidth) > this.getColumnWidthPixels(previousWidth)
				? measuredWidth
				: previousWidth;
		});
	}

	private getColumnWidthPixels(width: string): number {
		const value = Number.parseInt(formatColumnWidthInputValue(width), 10);
		return Number.isFinite(value) ? value : 0;
	}
}
