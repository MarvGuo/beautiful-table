import {
	buildHeaderKey,
	buildSampleKey,
	buildTableFingerprint,
	buildStructureKey,
} from "./table-fingerprint";
import type {
	TableIdentityDescriptor,
	TableIdentityAnchor,
	TableIdentityMatchScore,
	TableIdentityRecord,
	TableIdentityResolveResult,
	TableStableId,
} from "./table-identity-types";
import {
	computeIdentitySimilarity,
	createTableStableId,
} from "./table-identity-utils";

const EXACT_LINE_CONFIDENCE = 1;
const EXACT_LINE_MATCH_THRESHOLD = 60;
const PRIMARY_MATCH_THRESHOLD = 85;
const SECONDARY_MATCH_THRESHOLD = 75;
const EXACT_LINE_SCORE = 25;
const MIN_ANCHORED_BASE_MATCH_THRESHOLD = 75;
const MIN_SPECIFIC_CONTEXT_MATCH_SCORE = 4;
const MIN_SAMPLE_SCORE_FOR_WEAK_CONTEXT = 12;
const MIN_SAMPLE_SCORE_FOR_MISSING_REUSE = 12;
const PRIMARY_SCORE_GAP = 10;
const SECONDARY_SCORE_GAP = 15;
const PREFERRED_BASE_MATCH_THRESHOLD = 75;
const PREFERRED_TOTAL_MATCH_THRESHOLD = 75;
const PREFERRED_OVERRIDE_GAP = 20;
const PREFERRED_CONTINUITY_BONUS = 12;
const HEADING_ANCHOR_WEIGHT = 6;
const PREVIOUS_TEXT_ANCHOR_WEIGHT = 12;
const NEXT_TEXT_ANCHOR_WEIGHT = 12;
const PREVIOUS_TABLE_ANCHOR_WEIGHT = 5;
const NEXT_TABLE_ANCHOR_WEIGHT = 5;

export interface TableIdentityResolveOptions {
	createStableId?: () => TableStableId;
	reservedStableIds?: ReadonlySet<TableStableId>;
	preferredStableId?: TableStableId;
	missingStableIds?: ReadonlySet<TableStableId>;
}

export function resolveTableIdentity(
	descriptor: TableIdentityDescriptor,
	records: TableIdentityRecord[],
	options: TableIdentityResolveOptions = {},
): TableIdentityResolveResult {
	const reservedStableIds = options.reservedStableIds ?? null;
	const sameFileRecords = records.filter(
		(record) =>
			record.filePath === descriptor.filePath &&
			!(reservedStableIds?.has(record.stableId) ?? false),
	);
	const scoredCandidates = sameFileRecords
		.map((record) =>
			scoreTableIdentityCandidate(record, descriptor, {
				preferredStableId: options.preferredStableId,
				missingStableIds: options.missingStableIds,
			}),
		)
		.sort((left, right) => right.total - left.total);
	const bestCandidate = scoredCandidates[0];
	const secondCandidate = scoredCandidates[1];
	const preferredCandidate = getPreferredCandidate(
		scoredCandidates,
		options.preferredStableId,
	);

	if (
		preferredCandidate &&
		shouldPreferExistingStableId(preferredCandidate, bestCandidate)
	) {
		return {
			stableId: preferredCandidate.stableId,
			matchedBy:
				preferredCandidate.lineScore > 0 ? "line-near" : "fingerprint",
			confidence: Math.min(preferredCandidate.total, 100) / 100,
			debugScores: scoredCandidates.slice(0, 3),
		};
	}

	if (
		bestCandidate &&
		hasEnoughContextSupport(bestCandidate) &&
		bestCandidate.lineScore === EXACT_LINE_SCORE &&
		bestCandidate.baseTotal >= EXACT_LINE_MATCH_THRESHOLD &&
		hasEnoughLead(bestCandidate, secondCandidate, 1)
	) {
		return {
			stableId: bestCandidate.stableId,
			matchedBy: "line-exact",
			confidence: EXACT_LINE_CONFIDENCE,
			debugScores: scoredCandidates.slice(0, 3),
		};
	}

	if (
		bestCandidate &&
		hasEnoughContextSupport(bestCandidate) &&
		bestCandidate.total >= PRIMARY_MATCH_THRESHOLD &&
		bestCandidate.baseTotal >= MIN_ANCHORED_BASE_MATCH_THRESHOLD &&
		hasEnoughLead(bestCandidate, secondCandidate, PRIMARY_SCORE_GAP)
	) {
		return {
			stableId: bestCandidate.stableId,
			matchedBy: bestCandidate.lineScore > 0 ? "line-near" : "fingerprint",
			confidence: Math.min(bestCandidate.total, 100) / 100,
			debugScores: scoredCandidates.slice(0, 3),
		};
	}

	if (
		bestCandidate &&
		hasEnoughContextSupport(bestCandidate) &&
		bestCandidate.total >= SECONDARY_MATCH_THRESHOLD &&
		bestCandidate.baseTotal >= MIN_ANCHORED_BASE_MATCH_THRESHOLD &&
		hasEnoughLead(bestCandidate, secondCandidate, SECONDARY_SCORE_GAP)
	) {
		return {
			stableId: bestCandidate.stableId,
			matchedBy: "fingerprint",
			confidence: Math.min(bestCandidate.total, 100) / 100,
			debugScores: scoredCandidates.slice(0, 3),
		};
	}

	return {
		stableId: (options.createStableId ?? createTableStableId)(),
		matchedBy: "new",
		confidence: EXACT_LINE_CONFIDENCE,
		debugScores: scoredCandidates.slice(0, 3),
	};
}

export function scoreTableIdentityCandidate(
	record: TableIdentityRecord,
	descriptor: TableIdentityDescriptor,
	options: {
		preferredStableId?: TableStableId;
		missingStableIds?: ReadonlySet<TableStableId>;
	} = {},
): TableIdentityMatchScore {
	const descriptorFingerprint = buildTableFingerprint(descriptor);
	const lineDistance = Math.abs(record.lastLineStart - descriptor.lineStart);
	const indexDistance = Math.abs(record.lastTableIndex - descriptor.tableIndex);
	const lineScore = getLineScore(lineDistance);
	const indexScore = getIndexScore(indexDistance);
	const isRecentlyMissing = options.missingStableIds?.has(record.stableId) ?? false;
	const structureScore =
		(record.columnCount === descriptor.columnCount ? 12 : 0) +
		(record.rowCount === descriptor.rowCount ? 5 : 0) +
		(record.hasHeader === descriptor.hasHeader ? 3 : 0);
	const headerScore = Math.round(
		computeIdentitySimilarity(
			record.fingerprint.headerKey || buildHeaderKey(record.headerTexts),
			descriptorFingerprint.headerKey,
		) * 35,
	);
	const sampleScore = Math.round(
		computeIdentitySimilarity(
			record.fingerprint.sampleKey,
			descriptorFingerprint.sampleKey,
		) * 15,
	);
	const anchorBreakdown = scoreTableIdentityAnchor(
		record.contextAnchor,
		descriptor.contextAnchor,
	);
	const anchorScore = anchorBreakdown.total;
	const isShadowedBySimilarNeighbor = hasShadowedSimilarNeighbor(
		record,
		descriptor,
	);
	const preferredScore =
		options.preferredStableId === record.stableId ? PREFERRED_CONTINUITY_BONUS : 0;
	const baseTotal =
		lineScore +
		structureScore +
		headerScore +
		sampleScore +
		indexScore;
	const total = baseTotal + anchorScore + preferredScore;

	return {
		stableId: record.stableId,
		total,
		baseTotal,
		preferredScore,
		isRecentlyMissing,
		lineScore,
		structureScore,
		headerScore,
		sampleScore,
		indexScore,
		headingAnchorScore: anchorBreakdown.headingScore,
		specificAnchorScore: anchorBreakdown.specificScore,
		hasComparableSpecificContext: anchorBreakdown.hasComparableSpecificContext,
		isShadowedBySimilarNeighbor,
		anchorScore,
	};
}

export function createIdentityRecordFromDescriptor(
	descriptor: TableIdentityDescriptor,
	stableId: TableStableId,
	now: number = Date.now(),
): TableIdentityRecord {
	return {
		stableId,
		filePath: descriptor.filePath,
		lastRuntimeKey: descriptor.runtimeKey,
		lastLineStart: descriptor.lineStart,
		lastTableIndex: descriptor.tableIndex,
		columnCount: descriptor.columnCount,
		rowCount: descriptor.rowCount,
		hasHeader: descriptor.hasHeader,
		headerTexts: [...descriptor.headerTexts],
		fingerprint: buildTableFingerprint(descriptor),
		contextAnchor: {...descriptor.contextAnchor},
		createdAt: now,
		updatedAt: now,
	};
}

export function refreshIdentityRecordFromDescriptor(
	record: TableIdentityRecord,
	descriptor: TableIdentityDescriptor,
	now: number = Date.now(),
): TableIdentityRecord {
	record.lastRuntimeKey = descriptor.runtimeKey;
	record.lastLineStart = descriptor.lineStart;
	record.lastTableIndex = descriptor.tableIndex;
	record.columnCount = descriptor.columnCount;
	record.rowCount = descriptor.rowCount;
	record.hasHeader = descriptor.hasHeader;
	record.headerTexts = [...descriptor.headerTexts];
	record.fingerprint = buildTableFingerprint(descriptor);
	if (hasContextAnchorValue(descriptor.contextAnchor)) {
		record.contextAnchor = {...descriptor.contextAnchor};
	}
	record.updatedAt = now;
	return record;
}

function getLineScore(lineDistance: number): number {
	if (lineDistance === 0) {
		return 25;
	}

	if (lineDistance <= 3) {
		return 20;
	}

	if (lineDistance <= 10) {
		return 10;
	}

	return 0;
}

function getIndexScore(indexDistance: number): number {
	if (indexDistance === 0) {
		return 5;
	}

	if (indexDistance === 1) {
		return 3;
	}

	if (indexDistance <= 3) {
		return 1;
	}

	return 0;
}

function hasEnoughLead(
	bestCandidate: TableIdentityMatchScore,
	secondCandidate: TableIdentityMatchScore | undefined,
	minimumLead: number,
): boolean {
	if (!secondCandidate) {
		return true;
	}

	if (
		bestCandidate.isRecentlyMissing &&
		secondCandidate.isRecentlyMissing &&
		bestCandidate.sampleScore >= MIN_SAMPLE_SCORE_FOR_MISSING_REUSE &&
		secondCandidate.sampleScore >= MIN_SAMPLE_SCORE_FOR_MISSING_REUSE &&
		bestCandidate.specificAnchorScore >= MIN_SPECIFIC_CONTEXT_MATCH_SCORE &&
		secondCandidate.specificAnchorScore === 0 &&
		bestCandidate.total >= secondCandidate.total
	) {
		return true;
	}

	const anchorLead = Math.max(
		0,
		bestCandidate.anchorScore - secondCandidate.anchorScore,
	);
	const requiredLead = Math.max(
		4,
		minimumLead - Math.floor(anchorLead / 4),
	);
	return bestCandidate.total - secondCandidate.total >= requiredLead;
}

function getPreferredCandidate(
	scoredCandidates: TableIdentityMatchScore[],
	preferredStableId: TableStableId | undefined,
): TableIdentityMatchScore | undefined {
	if (!preferredStableId) {
		return undefined;
	}

	return scoredCandidates.find(
		(candidate) => candidate.stableId === preferredStableId,
	);
}

function shouldPreferExistingStableId(
	preferredCandidate: TableIdentityMatchScore,
	bestCandidate: TableIdentityMatchScore | undefined,
): boolean {
	if (
		preferredCandidate.baseTotal < PREFERRED_BASE_MATCH_THRESHOLD ||
		preferredCandidate.total < PREFERRED_TOTAL_MATCH_THRESHOLD
	) {
		return false;
	}

	if (!bestCandidate || bestCandidate.stableId === preferredCandidate.stableId) {
		return true;
	}

	return bestCandidate.total - preferredCandidate.total <= PREFERRED_OVERRIDE_GAP;
}

function hasEnoughContextSupport(
	candidate: TableIdentityMatchScore,
): boolean {
	if (
		candidate.isRecentlyMissing &&
		candidate.sampleScore < MIN_SAMPLE_SCORE_FOR_MISSING_REUSE
	) {
		return false;
	}

	if (candidate.isShadowedBySimilarNeighbor) {
		return false;
	}

	if (!candidate.hasComparableSpecificContext) {
		return true;
	}

	return (
		candidate.specificAnchorScore >= MIN_SPECIFIC_CONTEXT_MATCH_SCORE ||
		candidate.sampleScore >= MIN_SAMPLE_SCORE_FOR_WEAK_CONTEXT
	);
}

export function buildIdentityRecordKeys(
	record: TableIdentityRecord,
): string[] {
	return [
		record.fingerprint.headerKey || buildHeaderKey(record.headerTexts),
		record.fingerprint.sampleKey,
		record.fingerprint.structureKey ||
			buildStructureKey({
				columnCount: record.columnCount,
				rowCount: record.rowCount,
				hasHeader: record.hasHeader,
			}),
	];
}

function scoreTableIdentityAnchor(
	recordAnchor: TableIdentityAnchor,
	descriptorAnchor: TableIdentityAnchor,
): {
	total: number;
	headingScore: number;
	specificScore: number;
	hasComparableSpecificContext: boolean;
} {
	const headingScore = Math.round(
		computeAnchorSimilarity(
			recordAnchor.headingKey,
			descriptorAnchor.headingKey,
		) * HEADING_ANCHOR_WEIGHT,
	);
	const previousTextScore = Math.round(
		computeAnchorSimilarity(
			recordAnchor.previousTextKey,
			descriptorAnchor.previousTextKey,
		) * PREVIOUS_TEXT_ANCHOR_WEIGHT,
	);
	const nextTextScore = Math.round(
		computeAnchorSimilarity(
			recordAnchor.nextTextKey,
			descriptorAnchor.nextTextKey,
		) * NEXT_TEXT_ANCHOR_WEIGHT,
	);
	const previousTableScore = Math.round(
		computeAnchorSimilarity(
			recordAnchor.previousTableKey,
			descriptorAnchor.previousTableKey,
		) * PREVIOUS_TABLE_ANCHOR_WEIGHT,
	);
	const nextTableScore = Math.round(
		computeAnchorSimilarity(
			recordAnchor.nextTableKey,
			descriptorAnchor.nextTableKey,
		) * NEXT_TABLE_ANCHOR_WEIGHT,
	);
	const specificScore =
		previousTextScore +
		nextTextScore +
		previousTableScore +
		nextTableScore;

	return {
		total: headingScore + specificScore,
		headingScore,
		specificScore,
		hasComparableSpecificContext:
			hasComparableAnchorValue(
				recordAnchor.previousTextKey,
				descriptorAnchor.previousTextKey,
			) ||
			hasComparableAnchorValue(
				recordAnchor.nextTextKey,
				descriptorAnchor.nextTextKey,
			) ||
			hasComparableAnchorValue(
				recordAnchor.previousTableKey,
				descriptorAnchor.previousTableKey,
			) ||
			hasComparableAnchorValue(
				recordAnchor.nextTableKey,
				descriptorAnchor.nextTableKey,
			),
	};
}

function hasShadowedSimilarNeighbor(
	record: TableIdentityRecord,
	descriptor: TableIdentityDescriptor,
): boolean {
	return (
		isShadowedByNextSimilarNeighbor(record, descriptor) ||
		isShadowedByPreviousSimilarNeighbor(record, descriptor)
	);
}

function isShadowedByNextSimilarNeighbor(
	record: TableIdentityRecord,
	descriptor: TableIdentityDescriptor,
): boolean {
	return (
		record.contextAnchor.nextTextKey.length > 0 &&
		descriptor.contextAnchor.nextTextKey.length === 0 &&
		matchesRecordFingerprintNeighbor(record, descriptor.contextAnchor.nextTableKey)
	);
}

function isShadowedByPreviousSimilarNeighbor(
	record: TableIdentityRecord,
	descriptor: TableIdentityDescriptor,
): boolean {
	return (
		record.contextAnchor.previousTextKey.length > 0 &&
		descriptor.contextAnchor.previousTextKey.length === 0 &&
		matchesRecordFingerprintNeighbor(record, descriptor.contextAnchor.previousTableKey)
	);
}

function matchesRecordFingerprintNeighbor(
	record: TableIdentityRecord,
	neighborKey: string,
): boolean {
	if (neighborKey.length === 0) {
		return false;
	}

	const recordNeighborKey = [
		record.fingerprint.headerKey || buildHeaderKey(record.headerTexts),
		record.fingerprint.sampleKey,
	]
		.filter((value) => value.length > 0)
		.join("\u241e");

	if (recordNeighborKey.length === 0) {
		return false;
	}

	return computeIdentitySimilarity(recordNeighborKey, neighborKey) >= 0.9;
}

function computeAnchorSimilarity(
	left: string,
	right: string,
): number {
	if (!left || !right) {
		return 0;
	}

	return computeIdentitySimilarity(left, right);
}

function hasComparableAnchorValue(
	left: string,
	right: string,
): boolean {
	return left.length > 0 && right.length > 0;
}

function hasContextAnchorValue(
	anchor: TableIdentityAnchor,
): boolean {
	return Object.values(anchor).some((value) => value.length > 0);
}
