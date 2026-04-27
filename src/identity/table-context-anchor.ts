import type {Text} from "@codemirror/state";
import type {MarkdownTableBlock} from "../markdown/markdown-table";
import {splitMarkdownTableRow} from "../markdown/markdown-table";
import type {TableIdentityAnchor} from "./table-identity-types";
import {buildHeaderKey, buildSampleKey} from "./table-fingerprint";
import {normalizeIdentityText, normalizeIdentityTextList} from "./table-identity-utils";

const MAX_HEADING_DEPTH = 3;

export function buildMarkdownTableContextAnchor(
	doc: Text,
	blocks: MarkdownTableBlock[],
	block: MarkdownTableBlock,
): TableIdentityAnchor {
	return {
		headingKey: buildHeadingPathKey(doc, block.startLine),
		previousTextKey: buildPreviousTextKey(doc, blocks, block),
		nextTextKey: buildNextTextKey(doc, blocks, block),
		previousTableKey: buildNeighborTableKey(doc, blocks[block.index - 1]),
		nextTableKey: buildNeighborTableKey(doc, blocks[block.index + 1]),
	};
}

function buildHeadingPathKey(
	doc: Text,
	beforeLine: number,
): string {
	const stack: Array<{level: number; text: string}> = [];

	for (let lineNumber = 1; lineNumber < beforeLine; lineNumber += 1) {
		const heading = parseMarkdownHeading(doc.line(lineNumber).text);
		if (!heading) {
			continue;
		}

		while (stack.length > 0 && stack[stack.length - 1]!.level >= heading.level) {
			stack.pop();
		}

		stack.push(heading);
	}

	return buildHeaderKey(
		stack.slice(-MAX_HEADING_DEPTH).map((heading) => heading.text),
	);
}

function buildPreviousTextKey(
	doc: Text,
	blocks: MarkdownTableBlock[],
	block: MarkdownTableBlock,
): string {
	const minimumLine =
		blocks[block.index - 1]?.endLine !== undefined
			? blocks[block.index - 1]!.endLine + 1
			: 1;
	return buildAdjacentTextKey(doc, minimumLine, block.startLine - 1, "backward");
}

function buildNextTextKey(
	doc: Text,
	blocks: MarkdownTableBlock[],
	block: MarkdownTableBlock,
): string {
	const maximumLine =
		blocks[block.index + 1]?.startLine !== undefined
			? blocks[block.index + 1]!.startLine - 1
			: doc.lines;
	return buildAdjacentTextKey(doc, block.endLine + 1, maximumLine, "forward");
}

function buildAdjacentTextKey(
	doc: Text,
	startLine: number,
	endLine: number,
	direction: "backward" | "forward",
): string {
	if (startLine > endLine) {
		return "";
	}

	let cursor = direction === "backward" ? endLine : startLine;

	while (
		cursor >= startLine &&
		cursor <= endLine &&
		doc.line(cursor).text.trim().length === 0
	) {
		cursor += direction === "backward" ? -1 : 1;
	}

	if (cursor < startLine || cursor > endLine) {
		return "";
	}

	const lines: string[] = [];
	for (
		let lineNumber = cursor;
		lineNumber >= startLine && lineNumber <= endLine;
		lineNumber += direction === "backward" ? -1 : 1
	) {
		const lineText = doc.line(lineNumber).text.trim();
		if (lineText.length === 0) {
			break;
		}

		if (direction === "backward") {
			lines.unshift(lineText);
		} else {
			lines.push(lineText);
		}
	}

	return buildTextAnchorKey(lines);
}

function buildNeighborTableKey(
	doc: Text,
	block: MarkdownTableBlock | undefined,
): string {
	if (!block) {
		return "";
	}

	const headerTexts = normalizeIdentityTextList(
		splitMarkdownTableRow(doc.line(block.headerLine).text.trim()),
	);
	const firstBodyRow =
		block.bodyStartLine <= block.endLine
			? normalizeIdentityTextList(
				splitMarkdownTableRow(doc.line(block.bodyStartLine).text.trim()),
			)
			: [];

	const headerKey = buildHeaderKey(headerTexts);
	const sampleKey = firstBodyRow.length > 0 ? buildSampleKey([firstBodyRow]) : "";

	return [headerKey, sampleKey].filter((value) => value.length > 0).join("\u241e");
}

function buildTextAnchorKey(lines: string[]): string {
	return lines
		.map((line) => normalizeContextLine(line))
		.filter((line) => line.length > 0)
		.join("\u241f");
}

function normalizeContextLine(line: string): string {
	return normalizeIdentityText(
		line
			.replace(/^\s{0,3}(#{1,6})\s+/, "")
			.replace(/\s+#+\s*$/, "")
			.replace(/^\s{0,3}>\s?/, "")
			.replace(/^\s{0,3}[-*+]\s+/, "")
			.replace(/^\s{0,3}\d+\.\s+/, ""),
	);
}

function parseMarkdownHeading(
	line: string,
): {level: number; text: string} | null {
	const match = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
	if (!match) {
		return null;
	}

	const text = normalizeIdentityText(match[2] ?? "");
	if (text.length === 0) {
		return null;
	}

	return {
		level: match[1]?.length ?? 1,
		text,
	};
}
