import {Text} from "@codemirror/state";

export interface MarkdownTableBlock {
	index: number;
	startLine: number;
	endLine: number;
	headerLine: number;
	separatorLine: number;
	bodyStartLine: number;
	columnCount: number;
}

export interface MarkdownTableColumnSwapResult {
	source: string;
	replacement: string;
	startLineIndex: number;
	endLineIndex: number;
}

export interface MarkdownTableLineRange {
	startLineIndex: number;
	endLineIndex: number;
}

export function getMarkdownTableBlocks(doc: Text): MarkdownTableBlock[] {
	const blocks: MarkdownTableBlock[] = [];
	let currentLine = 1;

	while (currentLine <= doc.lines) {
		const headerLine = doc.line(currentLine);
		const separatorLineNumber = currentLine + 1;

		if (
			separatorLineNumber <= doc.lines &&
			isMarkdownTableRow(headerLine.text) &&
			isMarkdownTableSeparator(doc.line(separatorLineNumber).text)
		) {
			let endLine = separatorLineNumber;
			let nextLine = separatorLineNumber + 1;

			while (nextLine <= doc.lines && isMarkdownTableRow(doc.line(nextLine).text)) {
				endLine = nextLine;
				nextLine += 1;
			}
			const columnCount = getBlockColumnCount(doc, currentLine, endLine);

			blocks.push({
				index: blocks.length,
				startLine: currentLine,
				endLine,
				headerLine: currentLine,
				separatorLine: separatorLineNumber,
				bodyStartLine: separatorLineNumber + 1,
				columnCount,
			});

			currentLine = endLine + 1;
			continue;
		}

		currentLine += 1;
	}

	return blocks;
}

export function getMarkdownTableBlockAtLine(
	blocks: MarkdownTableBlock[],
	lineNumber: number,
): MarkdownTableBlock | null {
	return blocks.find(
		(block) => lineNumber >= block.startLine && lineNumber <= block.endLine,
	) ?? null;
}

export function swapMarkdownTableColumns(
	source: string,
	tableIndex: number,
	fromIndex: number,
	toIndex: number,
): MarkdownTableColumnSwapResult | null {
	return reorderMarkdownTableColumn(source, tableIndex, fromIndex, toIndex, "swap");
}

export function moveMarkdownTableColumn(
	source: string,
	tableIndex: number,
	fromIndex: number,
	toIndex: number,
): MarkdownTableColumnSwapResult | null {
	return reorderMarkdownTableColumn(source, tableIndex, fromIndex, toIndex, "move");
}

export function remapMarkdownTableColumns(
	source: string,
	tableIndex: number,
	newToOldColumnIndexes: number[],
): MarkdownTableColumnSwapResult | null {
	const lineEnding = source.includes("\r\n") ? "\r\n" : "\n";
	const lines = source.split(/\r?\n/);
	const block = getMarkdownTableBlockFromLines(lines, tableIndex);

	if (
		!block ||
		newToOldColumnIndexes.length !== block.columnCount ||
		!isValidColumnRemap(newToOldColumnIndexes, block.columnCount)
	) {
		return null;
	}

	const replacementLines = lines
		.slice(block.startLineIndex, block.endLineIndex + 1)
		.map((line) =>
			formatMarkdownTableRowWithCells(
				line,
				remapTableCells(
					splitMarkdownTableRow(line.trim()),
					block.columnCount,
					newToOldColumnIndexes,
				),
			),
		);
	const nextLines = [...lines];
	nextLines.splice(
		block.startLineIndex,
		block.endLineIndex - block.startLineIndex + 1,
		...replacementLines,
	);

	return {
		source: nextLines.join(lineEnding),
		replacement: replacementLines.join(lineEnding),
		startLineIndex: block.startLineIndex,
		endLineIndex: block.endLineIndex,
	};
}

export function getMarkdownTableColumnSignatures(
	source: string,
	tableIndex: number,
): string[] | null {
	const lines = source.split(/\r?\n/);
	const block = getMarkdownTableBlockFromLines(lines, tableIndex);
	if (!block) {
		return null;
	}

	const signatures = Array.from({length: block.columnCount}, () => [] as string[]);

	for (
		let lineIndex = block.startLineIndex;
		lineIndex <= block.endLineIndex;
		lineIndex += 1
	) {
		if (lineIndex === block.startLineIndex + 1) {
			continue;
		}

		const cells = splitMarkdownTableRow((lines[lineIndex] ?? "").trim());
		for (let columnIndex = 0; columnIndex < block.columnCount; columnIndex += 1) {
			signatures[columnIndex]?.push(
				normalizeColumnSignatureText(cells[columnIndex] ?? ""),
			);
		}
	}

	return signatures.map((columnSignatures) =>
		columnSignatures.slice(0, 12).join("\u241f"),
	);
}

export function getMarkdownTableLineRange(
	source: string,
	tableIndex: number,
): MarkdownTableLineRange | null {
	const block = getMarkdownTableBlockFromLines(source.split(/\r?\n/), tableIndex);
	return block
		? {
			startLineIndex: block.startLineIndex,
			endLineIndex: block.endLineIndex,
		}
		: null;
}

function reorderMarkdownTableColumn(
	source: string,
	tableIndex: number,
	fromIndex: number,
	toIndex: number,
	mode: "move" | "swap",
): MarkdownTableColumnSwapResult | null {
	if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) {
		return null;
	}

	const lineEnding = source.includes("\r\n") ? "\r\n" : "\n";
	const lines = source.split(/\r?\n/);
	const block = getMarkdownTableBlockFromLines(lines, tableIndex);

	if (!block || fromIndex >= block.columnCount || toIndex >= block.columnCount) {
		return null;
	}

	const replacementLines = lines
		.slice(block.startLineIndex, block.endLineIndex + 1)
		.map((line) =>
			formatMarkdownTableRowWithCells(
				line,
				mode === "swap"
					? swapTableCells(
						splitMarkdownTableRow(line.trim()),
						block.columnCount,
						fromIndex,
						toIndex,
					)
					: moveTableCell(
						splitMarkdownTableRow(line.trim()),
						block.columnCount,
						fromIndex,
						toIndex,
					),
			),
		);
	const nextLines = [...lines];
	nextLines.splice(
		block.startLineIndex,
		block.endLineIndex - block.startLineIndex + 1,
		...replacementLines,
	);

	return {
		source: nextLines.join(lineEnding),
		replacement: replacementLines.join(lineEnding),
		startLineIndex: block.startLineIndex,
		endLineIndex: block.endLineIndex,
	};
}

function isMarkdownTableRow(line: string): boolean {
	const trimmed = line.trim();

	if (!trimmed || !trimmed.includes("|")) {
		return false;
	}

	const cells = splitMarkdownTableRow(trimmed);
	return cells.length > 1;
}

function isMarkdownTableSeparator(line: string): boolean {
	const cells = splitMarkdownTableRow(line.trim())
		.map((cell) => cell.trim())
		.filter((cell) => cell.length > 0);

	if (cells.length === 0) {
		return false;
	}

	return cells.every((cell) => /^:?-+:?$/.test(cell));
}

export function splitMarkdownTableRow(line: string): string[] {
	const withoutLeadingPipe = line.startsWith("|") ? line.slice(1) : line;
	const normalizedLine =
		withoutLeadingPipe.endsWith("|") &&
		!isEscapedCharacter(withoutLeadingPipe, withoutLeadingPipe.length - 1)
			? withoutLeadingPipe.slice(0, -1)
			: withoutLeadingPipe;

	const cells: string[] = [];
	let currentCell = "";
	let isInCodeSpan = false;
	let codeSpanFenceLength = 0;

	for (let index = 0; index < normalizedLine.length; index += 1) {
		const character = normalizedLine[index] ?? "";

		if (character === "`" && !isEscapedCharacter(normalizedLine, index)) {
			const fenceLength = countRepeatedCharacters(normalizedLine, index, "`");
			if (!isInCodeSpan) {
				isInCodeSpan = true;
				codeSpanFenceLength = fenceLength;
			} else if (fenceLength === codeSpanFenceLength) {
				isInCodeSpan = false;
				codeSpanFenceLength = 0;
			}

			currentCell += normalizedLine.slice(index, index + fenceLength);
			index += fenceLength - 1;
			continue;
		}

		if (
			character === "|" &&
			!isInCodeSpan &&
			!isEscapedCharacter(normalizedLine, index)
		) {
			cells.push(currentCell);
			currentCell = "";
			continue;
		}

		currentCell += character;
	}

	cells.push(currentCell);
	return cells;
}

export function isEscapedCharacter(text: string, index: number): boolean {
	let backslashCount = 0;

	for (
		let currentIndex = index - 1;
		currentIndex >= 0 && text[currentIndex] === "\\";
		currentIndex -= 1
	) {
		backslashCount += 1;
	}

	return backslashCount % 2 === 1;
}

function countRepeatedCharacters(
	text: string,
	startIndex: number,
	character: string,
): number {
	let count = 0;

	while (text[startIndex + count] === character) {
		count += 1;
	}

	return count;
}

function getBlockColumnCount(doc: Text, startLine: number, endLine: number): number {
	let maxColumns = 0;

	for (let lineNumber = startLine; lineNumber <= endLine; lineNumber += 1) {
		const lineText = doc.line(lineNumber).text.trim();
		if (!lineText) {
			continue;
		}

		maxColumns = Math.max(maxColumns, splitMarkdownTableRow(lineText).length);
	}

	return maxColumns;
}

interface MarkdownTableLineBlock {
	startLineIndex: number;
	endLineIndex: number;
	columnCount: number;
}

function getMarkdownTableBlockFromLines(
	lines: string[],
	targetTableIndex: number,
): MarkdownTableLineBlock | null {
	let currentTableIndex = 0;
	let currentLineIndex = 0;

	while (currentLineIndex < lines.length) {
		const separatorLineIndex = currentLineIndex + 1;
		if (
			separatorLineIndex < lines.length &&
			isMarkdownTableRow(lines[currentLineIndex] ?? "") &&
			isMarkdownTableSeparator(lines[separatorLineIndex] ?? "")
		) {
			let endLineIndex = separatorLineIndex;
			let nextLineIndex = separatorLineIndex + 1;
			while (
				nextLineIndex < lines.length &&
				isMarkdownTableRow(lines[nextLineIndex] ?? "")
			) {
				endLineIndex = nextLineIndex;
				nextLineIndex += 1;
			}

			if (currentTableIndex === targetTableIndex) {
				return {
					startLineIndex: currentLineIndex,
					endLineIndex,
					columnCount: getLineBlockColumnCount(
						lines,
						currentLineIndex,
						endLineIndex,
					),
				};
			}

			currentTableIndex += 1;
			currentLineIndex = endLineIndex + 1;
			continue;
		}

		currentLineIndex += 1;
	}

	return null;
}

function getLineBlockColumnCount(
	lines: string[],
	startLineIndex: number,
	endLineIndex: number,
): number {
	let maxColumns = 0;

	for (
		let lineIndex = startLineIndex;
		lineIndex <= endLineIndex;
		lineIndex += 1
	) {
		const lineText = (lines[lineIndex] ?? "").trim();
		if (!lineText) {
			continue;
		}

		maxColumns = Math.max(maxColumns, splitMarkdownTableRow(lineText).length);
	}

	return maxColumns;
}

function swapTableCells(
	cells: string[],
	columnCount: number,
	fromIndex: number,
	toIndex: number,
): string[] {
	const nextCells = Array.from(
		{length: columnCount},
		(_, columnIndex) => cells[columnIndex] ?? "",
	);
	const fromCell = nextCells[fromIndex] ?? "";
	nextCells[fromIndex] = nextCells[toIndex] ?? "";
	nextCells[toIndex] = fromCell;

	return nextCells;
}

function moveTableCell(
	cells: string[],
	columnCount: number,
	fromIndex: number,
	toIndex: number,
): string[] {
	const nextCells = Array.from(
		{length: columnCount},
		(_, columnIndex) => cells[columnIndex] ?? "",
	);
	const movedCells = nextCells.splice(fromIndex, 1);
	nextCells.splice(toIndex, 0, movedCells[0] ?? "");

	return nextCells;
}

function remapTableCells(
	cells: string[],
	columnCount: number,
	newToOldColumnIndexes: number[],
): string[] {
	const normalizedCells = Array.from(
		{length: columnCount},
		(_, columnIndex) => cells[columnIndex] ?? "",
	);

	return newToOldColumnIndexes.map((oldColumnIndex) =>
		normalizedCells[oldColumnIndex] ?? "",
	);
}

function isValidColumnRemap(
	newToOldColumnIndexes: number[],
	columnCount: number,
): boolean {
	if (newToOldColumnIndexes.length !== columnCount) {
		return false;
	}

	const seenIndexes = new Set(newToOldColumnIndexes);
	return seenIndexes.size === columnCount &&
		newToOldColumnIndexes.every(
			(columnIndex) => Number.isInteger(columnIndex) &&
				columnIndex >= 0 &&
				columnIndex < columnCount,
		);
}

function normalizeColumnSignatureText(text: string): string {
	return text
		.replace(/\\\|/g, "|")
		.replace(/`([^`]*)`/g, "$1")
		.replace(/\s+/g, " ")
		.trim();
}

function formatMarkdownTableRowWithCells(line: string, cells: string[]): string {
	const indent = line.match(/^\s*/)?.[0] ?? "";
	return `${indent}| ${cells.map((cell) => cell.trim()).join(" | ")} |`;
}
