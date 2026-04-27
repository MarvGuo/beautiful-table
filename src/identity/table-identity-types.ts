export type TableStableId = string;

export type TableIdentityMatchKind =
	| "line-exact"
	| "line-near"
	| "fingerprint"
	| "new";

export interface TableIdentityAnchor {
	headingKey: string;
	previousTextKey: string;
	nextTextKey: string;
	previousTableKey: string;
	nextTableKey: string;
}

export interface TableIdentityDescriptor {
	filePath: string;
	runtimeKey: string;
	lineStart: number;
	tableIndex: number;
	columnCount: number;
	rowCount: number;
	hasHeader: boolean;
	headerTexts: string[];
	sampleRows: string[][];
	contextAnchor: TableIdentityAnchor;
}

export interface TableFingerprint {
	headerKey: string;
	sampleKey: string;
	structureKey: string;
}

export interface TableIdentityRecord {
	stableId: TableStableId;
	filePath: string;
	lastRuntimeKey: string;
	lastLineStart: number;
	lastTableIndex: number;
	columnCount: number;
	rowCount: number;
	hasHeader: boolean;
	headerTexts: string[];
	fingerprint: TableFingerprint;
	contextAnchor: TableIdentityAnchor;
	createdAt: number;
	updatedAt: number;
}

export interface TableIdentityMatchScore {
	stableId: TableStableId;
	total: number;
	baseTotal: number;
	preferredScore: number;
	isRecentlyMissing: boolean;
	lineScore: number;
	structureScore: number;
	headerScore: number;
	sampleScore: number;
	indexScore: number;
	headingAnchorScore: number;
	specificAnchorScore: number;
	hasComparableSpecificContext: boolean;
	isShadowedBySimilarNeighbor: boolean;
	anchorScore: number;
}

export interface TableIdentityResolveResult {
	stableId: TableStableId;
	matchedBy: TableIdentityMatchKind;
	confidence: number;
	debugScores: TableIdentityMatchScore[];
}

export const EMPTY_TABLE_FINGERPRINT: TableFingerprint = {
	headerKey: "",
	sampleKey: "",
	structureKey: "",
};

export const EMPTY_TABLE_IDENTITY_ANCHOR: TableIdentityAnchor = {
	headingKey: "",
	previousTextKey: "",
	nextTextKey: "",
	previousTableKey: "",
	nextTableKey: "",
};

export function normalizeTableIdentityAnchor(
	anchor: Partial<TableIdentityAnchor> | null | undefined,
): TableIdentityAnchor {
	return {
		headingKey: anchor?.headingKey ?? EMPTY_TABLE_IDENTITY_ANCHOR.headingKey,
		previousTextKey:
			anchor?.previousTextKey ?? EMPTY_TABLE_IDENTITY_ANCHOR.previousTextKey,
		nextTextKey: anchor?.nextTextKey ?? EMPTY_TABLE_IDENTITY_ANCHOR.nextTextKey,
		previousTableKey:
			anchor?.previousTableKey ?? EMPTY_TABLE_IDENTITY_ANCHOR.previousTableKey,
		nextTableKey:
			anchor?.nextTableKey ?? EMPTY_TABLE_IDENTITY_ANCHOR.nextTableKey,
	};
}

export function hasTableIdentityAnchor(
	anchor: TableIdentityAnchor | null | undefined,
): boolean {
	if (!anchor) {
		return false;
	}

	return Object.values(anchor).some((value) => value.length > 0);
}

export function normalizeTableIdentityRecord(
	record: Partial<TableIdentityRecord> | null | undefined,
): TableIdentityRecord | null {
	if (!record?.stableId || !record.filePath) {
		return null;
	}

	return {
		stableId: record.stableId,
		filePath: record.filePath,
		lastRuntimeKey: record.lastRuntimeKey ?? "",
		lastLineStart:
			typeof record.lastLineStart === "number" ? record.lastLineStart : -1,
		lastTableIndex:
			typeof record.lastTableIndex === "number" ? record.lastTableIndex : -1,
		columnCount: typeof record.columnCount === "number" ? record.columnCount : 0,
		rowCount: typeof record.rowCount === "number" ? record.rowCount : 0,
		hasHeader: record.hasHeader ?? true,
		headerTexts: Array.isArray(record.headerTexts)
			? record.headerTexts.map((value) => `${value ?? ""}`)
			: [],
		fingerprint: {
			headerKey: record.fingerprint?.headerKey ?? EMPTY_TABLE_FINGERPRINT.headerKey,
			sampleKey: record.fingerprint?.sampleKey ?? EMPTY_TABLE_FINGERPRINT.sampleKey,
			structureKey:
				record.fingerprint?.structureKey ?? EMPTY_TABLE_FINGERPRINT.structureKey,
		},
		contextAnchor: normalizeTableIdentityAnchor(record.contextAnchor),
		createdAt: typeof record.createdAt === "number" ? record.createdAt : Date.now(),
		updatedAt: typeof record.updatedAt === "number" ? record.updatedAt : Date.now(),
	};
}
