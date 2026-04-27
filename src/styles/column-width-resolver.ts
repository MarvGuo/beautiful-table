import {MIN_COLUMN_WIDTH} from "./table-style";

const MAX_COLUMN_WIDTH_RATIO = 0.35;
const COLUMN_RATIO_THRESHOLD = 3;
const COLUMN_RATIO_TARGET = 2.4;

export interface ColumnWidthResolverInput {
	minWidthsPx: number[];
	desiredWidthsPx: number[];
	maxWidthsPx: number[];
	weights: number[];
	availableWidthPx: number;
}

export function resolveColumnWidths({
	availableWidthPx,
	desiredWidthsPx,
	maxWidthsPx,
	minWidthsPx,
	weights,
}: ColumnWidthResolverInput): number[] {
	const totalMinWidthPx = sum(minWidthsPx);
	if (totalMinWidthPx >= availableWidthPx) {
		return smoothColumnWidths([...minWidthsPx], minWidthsPx, availableWidthPx);
	}

	const upperBoundsPx = desiredWidthsPx.map((width, columnIndex) => {
		const softCapPx = Math.max(
			minWidthsPx[columnIndex] ?? MIN_COLUMN_WIDTH,
			Math.min(
				maxWidthsPx[columnIndex] ?? Number.POSITIVE_INFINITY,
				Math.floor(availableWidthPx * MAX_COLUMN_WIDTH_RATIO),
			),
		);

		return roundWidth(
			Math.max(
				minWidthsPx[columnIndex] ?? MIN_COLUMN_WIDTH,
				Math.min(width, softCapPx),
			),
		);
	});

	const totalUpperBoundPx = sum(upperBoundsPx);
	if (totalUpperBoundPx <= availableWidthPx) {
		return smoothColumnWidths([...upperBoundsPx], minWidthsPx, totalUpperBoundPx);
	}

	const resolvedWidthsPx = [...minWidthsPx];
	let remainingWidthPx = availableWidthPx - totalMinWidthPx;
	const capacitiesPx = upperBoundsPx.map((width, columnIndex) =>
		Math.max(0, width - (minWidthsPx[columnIndex] ?? MIN_COLUMN_WIDTH)),
	);

	while (remainingWidthPx > 0) {
		const activeIndexes = capacitiesPx
			.map((capacity, columnIndex) => ({capacity, columnIndex}))
			.filter(({capacity}) => capacity > 0);

		if (activeIndexes.length === 0) {
			break;
		}

		const activeWeight = sum(
			activeIndexes.map(({columnIndex}) => weights[columnIndex] ?? 0),
		);
		let distributedWidthPx = 0;

		for (const {columnIndex, capacity} of activeIndexes) {
			const proportionalShare = activeWeight > 0
				? remainingWidthPx * ((weights[columnIndex] ?? 0) / activeWeight)
				: remainingWidthPx / activeIndexes.length;
			const widthIncreasePx = Math.min(
				capacity,
				Math.max(1, Math.round(proportionalShare)),
			);

			resolvedWidthsPx[columnIndex] = roundWidth(
				(resolvedWidthsPx[columnIndex] ?? MIN_COLUMN_WIDTH) + widthIncreasePx,
			);
			capacitiesPx[columnIndex] = Math.max(
				0,
				(capacitiesPx[columnIndex] ?? 0) - widthIncreasePx,
			);
			distributedWidthPx += widthIncreasePx;
		}

		if (distributedWidthPx <= 0) {
			break;
		}

		remainingWidthPx = Math.max(0, remainingWidthPx - distributedWidthPx);
	}

	return smoothColumnWidths(resolvedWidthsPx, minWidthsPx, availableWidthPx);
}

function smoothColumnWidths(
	widthsPx: number[],
	minWidthsPx: number[],
	totalWidthPx: number,
): number[] {
	const smoothedWidthsPx = [...widthsPx];

	for (let pass = 0; pass < 2; pass += 1) {
		for (let columnIndex = 0; columnIndex < smoothedWidthsPx.length - 1; columnIndex += 1) {
			const leftWidthPx = smoothedWidthsPx[columnIndex] ?? MIN_COLUMN_WIDTH;
			const rightWidthPx = smoothedWidthsPx[columnIndex + 1] ?? MIN_COLUMN_WIDTH;
			const largerColumnIndex = leftWidthPx >= rightWidthPx
				? columnIndex
				: columnIndex + 1;
			const smallerColumnIndex = largerColumnIndex === columnIndex
				? columnIndex + 1
				: columnIndex;
			const largerWidthPx = smoothedWidthsPx[largerColumnIndex] ?? MIN_COLUMN_WIDTH;
			const smallerWidthPx = smoothedWidthsPx[smallerColumnIndex] ?? MIN_COLUMN_WIDTH;

			if (smallerWidthPx <= 0 || largerWidthPx / smallerWidthPx <= COLUMN_RATIO_THRESHOLD) {
				continue;
			}

			const targetLargerWidthPx = Math.ceil(smallerWidthPx * COLUMN_RATIO_TARGET);
			const transferableWidthPx = Math.min(
				Math.floor((largerWidthPx - targetLargerWidthPx) / 2),
				largerWidthPx - (minWidthsPx[largerColumnIndex] ?? MIN_COLUMN_WIDTH),
			);

			if (transferableWidthPx <= 0) {
				continue;
			}

			smoothedWidthsPx[largerColumnIndex] = roundWidth(largerWidthPx - transferableWidthPx);
			smoothedWidthsPx[smallerColumnIndex] = roundWidth(smallerWidthPx + transferableWidthPx);
		}
	}

	const currentTotalWidthPx = sum(smoothedWidthsPx);
	if (currentTotalWidthPx > totalWidthPx) {
		return rebalanceWidths(smoothedWidthsPx, minWidthsPx, currentTotalWidthPx - totalWidthPx);
	}

	return smoothedWidthsPx;
}

function rebalanceWidths(
	widthsPx: number[],
	minWidthsPx: number[],
	excessWidthPx: number,
): number[] {
	const rebalancedWidthsPx = [...widthsPx];
	let remainingExcessWidthPx = excessWidthPx;

	for (let columnIndex = 0; columnIndex < rebalancedWidthsPx.length; columnIndex += 1) {
		if (remainingExcessWidthPx <= 0) {
			break;
		}

		const currentWidthPx = rebalancedWidthsPx[columnIndex] ?? MIN_COLUMN_WIDTH;
		const minimumWidthPx = minWidthsPx[columnIndex] ?? MIN_COLUMN_WIDTH;
		const reducibleWidthPx = Math.max(0, currentWidthPx - minimumWidthPx);
		if (reducibleWidthPx <= 0) {
			continue;
		}

		const widthReductionPx = Math.min(reducibleWidthPx, remainingExcessWidthPx);
		rebalancedWidthsPx[columnIndex] = roundWidth(currentWidthPx - widthReductionPx);
		remainingExcessWidthPx -= widthReductionPx;
	}

	return rebalancedWidthsPx;
}

function sum(values: number[]): number {
	return values.reduce((total, value) => total + value, 0);
}

function roundWidth(width: number): number {
	return Math.max(MIN_COLUMN_WIDTH, Math.round(width));
}
