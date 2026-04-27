import {getTableColumnCount, getTableHeaderText} from "../styles/table-style";
import type {
	TableFingerprint,
	TableIdentityAnchor,
	TableIdentityDescriptor,
} from "./table-identity-types";
import {
	buildIdentitySampleKey,
	joinIdentityTextList,
	normalizeIdentityRow,
	normalizeIdentityText,
	normalizeIdentityTextList,
} from "./table-identity-utils";

const MAX_SAMPLE_ROWS = 3;

export interface BuildTableIdentityDescriptorInput {
	filePath: string;
	runtimeKey: string;
	lineStart: number;
	tableIndex: number;
	tableEl: HTMLTableElement;
	hasHeader?: boolean;
	contextAnchor?: Partial<TableIdentityAnchor>;
}

export function buildTableIdentityDescriptor(
	input: BuildTableIdentityDescriptorInput,
): TableIdentityDescriptor {
	const {filePath, runtimeKey, lineStart, tableIndex, tableEl} = input;
	const rows = Array.from(tableEl.rows);
	const columnCount = getTableColumnCount(tableEl);
	const hasHeader = input.hasHeader ?? detectTableHeader(tableEl, rows);
	const headerTexts = Array.from({length: columnCount}, (_, columnIndex) =>
		getTableHeaderText(tableEl, columnIndex),
	);
	const sampleSourceRows = rows.slice(hasHeader ? 1 : 0, hasHeader ? 4 : 3);
	const sampleRows = sampleSourceRows.map((row) =>
		Array.from({length: columnCount}, (_, columnIndex) =>
			normalizeIdentityText(row.cells[columnIndex]?.textContent ?? ""),
		),
	);

	return {
		filePath,
		runtimeKey,
		lineStart,
		tableIndex,
		columnCount,
		rowCount: rows.length,
		hasHeader,
		headerTexts: normalizeIdentityTextList(headerTexts),
		sampleRows,
		contextAnchor: {
			headingKey: input.contextAnchor?.headingKey ?? "",
			previousTextKey: input.contextAnchor?.previousTextKey ?? "",
			nextTextKey: input.contextAnchor?.nextTextKey ?? "",
			previousTableKey: input.contextAnchor?.previousTableKey ?? "",
			nextTableKey: input.contextAnchor?.nextTableKey ?? "",
		},
	};
}

export function buildTableFingerprint(
	descriptor: TableIdentityDescriptor,
): TableFingerprint {
	return {
		headerKey: buildHeaderKey(descriptor.headerTexts),
		sampleKey: buildSampleKey(descriptor.sampleRows),
		structureKey: buildStructureKey(descriptor),
	};
}

export function buildHeaderKey(headerTexts: string[]): string {
	return joinIdentityTextList(normalizeIdentityTextList(headerTexts));
}

export function buildSampleKey(sampleRows: string[][]): string {
	return buildIdentitySampleKey(
		sampleRows
			.slice(0, MAX_SAMPLE_ROWS)
			.map((row) => normalizeIdentityRow(row)),
	);
}

export function buildStructureKey(
	descriptor: Pick<
		TableIdentityDescriptor,
		"columnCount" | "rowCount" | "hasHeader"
	>,
): string {
	return [
		descriptor.columnCount,
		descriptor.rowCount,
		descriptor.hasHeader ? "header" : "no-header",
	].join("|");
}

function detectTableHeader(
	tableEl: HTMLTableElement,
	rows: HTMLTableRowElement[],
): boolean {
	if ((tableEl.tHead?.rows.length ?? 0) > 0) {
		return true;
	}

	return rows.length > 1;
}
