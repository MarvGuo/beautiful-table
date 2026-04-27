import {Text} from "@codemirror/state";
import {
	getMarkdownTableBlocks,
	isEscapedCharacter,
	splitMarkdownTableRow,
} from "./markdown-table";
import {normalizeTableMathLineBreaks} from "../rendering/table-math-normalizer";

export interface MarkdownTableMathRewrite {
	startLineIndex: number;
	endLineIndex: number;
	replacement: string;
}

export interface MarkdownTableMathRewriteResult {
	source: string;
	replacements: MarkdownTableMathRewrite[];
}

export function normalizeMarkdownTableMathSource(
	source: string,
): MarkdownTableMathRewriteResult {
	const lineEnding = source.includes("\r\n") ? "\r\n" : "\n";
	const originalLines = source.split(/\r?\n/);
	const compactedTableMath = compactMultilineTableMathBlocks(originalLines);
	const lines = compactedTableMath.lines;
	const nextLines = [...lines];
	const replacements: MarkdownTableMathRewrite[] = [];
	const blocks = getMarkdownTableBlocks(Text.of(lines));

	for (const block of blocks) {
		const startLineIndex = block.startLine - 1;
		const endLineIndex = block.endLine - 1;
		const replacementLines = lines
			.slice(startLineIndex, endLineIndex + 1)
			.map((line) => normalizeMarkdownTableMathLine(line));

		if (
			replacementLines.every(
				(line, lineOffset) =>
					line === lines[startLineIndex + lineOffset],
			)
		) {
			continue;
		}

		nextLines.splice(
			startLineIndex,
			endLineIndex - startLineIndex + 1,
			...replacementLines,
		);
		replacements.push({
			startLineIndex,
			endLineIndex,
			replacement: replacementLines.join(lineEnding),
		});
	}

	if (compactedTableMath.hasChanged) {
		const normalizedSource = nextLines.join(lineEnding);
		return {
			source: normalizedSource,
			replacements: [
				{
					startLineIndex: 0,
					endLineIndex: originalLines.length - 1,
					replacement: normalizedSource,
				},
			],
		};
	}

	return {
		source: nextLines.join(lineEnding),
		replacements,
	};
}

function normalizeMarkdownTableMathLine(
	line: string,
): string {
	const indent = line.match(/^\s*/)?.[0] ?? "";
	const trimmedLine = line.trim();

	if (!trimmedLine || !trimmedLine.includes("|")) {
		return line;
	}

	const cells = splitMarkdownTableRow(trimmedLine);
	if (cells.length <= 1) {
		return line;
	}

	let hasChanged = false;
	const nextCells = cells.map((cell) => {
		const nextCell = normalizeMarkdownTableMathCell(cell);
		hasChanged ||= nextCell !== cell;
		return nextCell;
	});

	if (!hasChanged) {
		return line;
	}

	const hasLeadingPipe = trimmedLine.startsWith("|");
	const hasTrailingPipe =
		trimmedLine.endsWith("|") &&
		!isEscapedCharacter(trimmedLine, trimmedLine.length - 1);

	return `${indent}${hasLeadingPipe ? "|" : ""}${nextCells.join("|")}${hasTrailingPipe ? "|" : ""}`;
}

function normalizeMarkdownTableMathCell(
	cell: string,
): string {
	const leadingWhitespaceLength = cell.match(/^\s*/)?.[0].length ?? 0;
	const trailingWhitespaceLength = cell.match(/\s*$/)?.[0].length ?? 0;
	const coreStart = leadingWhitespaceLength;
	const coreEnd = trailingWhitespaceLength === 0
		? cell.length
		: cell.length - trailingWhitespaceLength;
	const core = cell.slice(coreStart, coreEnd);
	const normalizedCore = normalizeTableMathLineBreaks(core, {
		convertHtmlBreaks: true,
		compactWhitespace: true,
	});

	if (normalizedCore === core) {
		return cell;
	}

	return `${cell.slice(0, coreStart)}${normalizedCore}${cell.slice(coreEnd)}`;
}

function compactMultilineTableMathBlocks(
	lines: string[],
): {lines: string[]; hasChanged: boolean} {
	const nextLines: string[] = [];
	let hasChanged = false;

	for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
		const currentLine = lines[lineIndex] ?? "";
		if (!startsMultilineTableMath(currentLine)) {
			nextLines.push(currentLine);
			continue;
		}

		const blockLines = [currentLine];
		let delimiterCount = countUnescapedBlockMathDelimiters(currentLine);
		let nextLineIndex = lineIndex + 1;

		while (nextLineIndex < lines.length && delimiterCount % 2 === 1) {
			const candidateLine = lines[nextLineIndex] ?? "";
			blockLines.push(candidateLine);
			delimiterCount += countUnescapedBlockMathDelimiters(candidateLine);
			nextLineIndex += 1;
		}

		if (delimiterCount % 2 === 1 || blockLines.length === 1) {
			nextLines.push(currentLine);
			continue;
		}

		nextLines.push(joinCompactedTableMathLines(blockLines));
		hasChanged = true;
		lineIndex = nextLineIndex - 1;
	}

	return {lines: nextLines, hasChanged};
}

function startsMultilineTableMath(
	line: string,
): boolean {
	const trimmedLine = line.trim();
	if (!trimmedLine.includes("|")) {
		return false;
	}

	return countUnescapedBlockMathDelimiters(trimmedLine) % 2 === 1;
}

function countUnescapedBlockMathDelimiters(
	line: string,
): number {
	let count = 0;

	for (let index = 0; index < line.length - 1; index += 1) {
		if (
			line[index] === "$" &&
			line[index + 1] === "$" &&
			!isEscapedCharacter(line, index)
		) {
			count += 1;
			index += 1;
		}
	}

	return count;
}

function joinCompactedTableMathLines(
	lines: string[],
): string {
	const indent = lines[0]?.match(/^\s*/)?.[0] ?? "";
	const compacted = lines
		.map((line, lineIndex) => {
			if (lineIndex === 0) {
				return line.trimEnd();
			}

			return line.trim();
		})
		.join(" ")
		.trimStart();

	return `${indent}${compacted}`;
}
