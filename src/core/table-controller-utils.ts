export function buildColumnIndexMap(
	previousSignatures: string[],
	nextSignatures: string[],
): number[] | null {
	const previousIndexesBySignature = new Map<string, number[]>();

	previousSignatures.forEach((signature, index) => {
		const indexes = previousIndexesBySignature.get(signature) ?? [];
		indexes.push(index);
		previousIndexesBySignature.set(signature, indexes);
	});

	const mappedIndexes: number[] = [];
	for (const signature of nextSignatures) {
		const indexes = previousIndexesBySignature.get(signature);
		const previousIndex = indexes?.shift();

		if (previousIndex === undefined) {
			return null;
		}

		mappedIndexes.push(previousIndex);
	}

	return mappedIndexes;
}

export function remapColumnArray<T>(
	values: T[],
	newToOldColumnIndexes: number[],
	fallbackValue: T,
): T[] {
	return newToOldColumnIndexes.map((oldColumnIndex) =>
		values[oldColumnIndex] ?? fallbackValue,
	);
}

export function moveColumnArray<T>(
	values: T[],
	columnCount: number,
	fromIndex: number,
	toIndex: number,
	fallbackValue: T,
): T[] {
	const nextValues = Array.from(
		{length: columnCount},
		(_, columnIndex) => values[columnIndex] ?? fallbackValue,
	);
	const movedValues = nextValues.splice(fromIndex, 1);
	nextValues.splice(toIndex, 0, movedValues[0] ?? fallbackValue);

	return nextValues;
}

export function arraysEqual(left: string[], right: string[]): boolean {
	return (
		left.length === right.length &&
		left.every((value, index) => value === right[index])
	);
}

export function countNonEmptyLabels(labels: string[]): number {
	return labels.reduce(
		(count, label) => count + (label.trim().length > 0 ? 1 : 0),
		0,
	);
}

export function normalizeColumnSignatureText(text: string): string {
	return text.replace(/\s+/g, " ").trim();
}
