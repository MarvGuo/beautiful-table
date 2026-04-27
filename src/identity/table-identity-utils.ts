import type {TableStableId} from "./table-identity-types";

export function normalizeIdentityText(value: string | null | undefined): string {
	return (value ?? "")
		.toLowerCase()
		.replace(/\s+/g, " ")
		.trim();
}

export function normalizeIdentityTextList(
	values: Array<string | null | undefined>,
): string[] {
	return values.map((value) => normalizeIdentityText(value));
}

export function joinIdentityTextList(values: string[]): string {
	return values.join("\u241f");
}

export function normalizeIdentityRow(
	cells: Array<string | null | undefined>,
): string[] {
	return normalizeIdentityTextList(cells);
}

export function buildIdentitySampleKey(sampleRows: string[][]): string {
	return sampleRows
		.map((row) => joinIdentityTextList(normalizeIdentityTextList(row)))
		.join("\u241e");
}

export function createTableStableId(now: number = Date.now()): TableStableId {
	const randomSuffix = Math.random().toString(36).slice(2, 10);
	return `bt-${now.toString(36)}-${randomSuffix}`;
}

export function computeIdentitySimilarity(left: string, right: string): number {
	if (!left && !right) {
		return 1;
	}

	if (!left || !right) {
		return 0;
	}

	if (left === right) {
		return 1;
	}

	const leftTokens = new Set(tokenizeIdentityKey(left));
	const rightTokens = new Set(tokenizeIdentityKey(right));
	if (leftTokens.size === 0 || rightTokens.size === 0) {
		return 0;
	}

	let intersectionSize = 0;
	for (const token of leftTokens) {
		if (rightTokens.has(token)) {
			intersectionSize += 1;
		}
	}

	return intersectionSize / (leftTokens.size + rightTokens.size - intersectionSize);
}

function tokenizeIdentityKey(value: string): string[] {
	return value
		.split(/[\s\u241e\u241f|]+/)
		.map((token) => token.trim())
		.filter((token) => token.length > 0);
}
