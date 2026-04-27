const INLINE_MATH_DELIMITER = "$";
const BLOCK_MATH_DELIMITER = "$$";
const INLINE_PAREN_OPEN = "\\(";
const INLINE_PAREN_CLOSE = "\\)";
const BLOCK_BRACKET_OPEN = "\\[";
const BLOCK_BRACKET_CLOSE = "\\]";
const LINE_BREAK_PATTERN = /\\\\(\s*\[[^\]]+\])?/g;
const HTML_BREAK_PATTERN = /(?:<|&lt;)br\s*\/?(?:>|&gt;)/gi;
const DEFERRED_NORMALIZATION_DELAYS = [40, 140];

export interface TableMathLineBreakOptions {
	convertHtmlBreaks?: boolean;
	compactWhitespace?: boolean;
}

export function normalizeMathLineBreaksInTex(
	source: string,
	options: TableMathLineBreakOptions = {},
): string {
	const {convertHtmlBreaks = true, compactWhitespace = false} = options;
	const normalizedSource = convertHtmlBreaks
		? source.replace(HTML_BREAK_PATTERN, "\n")
		: source;
	const lineBreakNormalized = normalizedSource.replace(
		LINE_BREAK_PATTERN,
		(_match, spacing: string | undefined) => `\\cr${spacing ?? ""}`,
	);

	if (!compactWhitespace) {
		return lineBreakNormalized;
	}

	return compactTexWhitespace(lineBreakNormalized);
}

export function normalizeTableMathLineBreaks(
	source: string,
	options: TableMathLineBreakOptions = {},
): string {
	let cursor = 0;
	let normalized = "";

	while (cursor < source.length) {
		if (source[cursor] === "`") {
			const nextCursor = appendCodeSpan(source, cursor, normalized);
			if (!nextCursor) {
				return normalized + source.slice(cursor);
			}

			normalized = nextCursor.output;
			cursor = nextCursor.cursor;
			continue;
		}

		const mathSegment = readMathSegment(source, cursor);
		if (!mathSegment) {
			normalized += source[cursor];
			cursor += 1;
			continue;
		}

		normalized += mathSegment.open;
		normalized += normalizeMathLineBreaksInTex(mathSegment.content, options);
		normalized += mathSegment.close;
		cursor = mathSegment.endIndex;
	}

	return normalized;
}

export function normalizeTableMathInTable(
	tableEl: HTMLTableElement,
): boolean {
	let hasChanged = false;

	for (const cell of Array.from(tableEl.querySelectorAll("th, td"))) {
		if (!(cell instanceof HTMLTableCellElement)) {
			continue;
		}

		if (normalizeSimpleMathCell(cell)) {
			hasChanged = true;
		}

		for (const mathElement of Array.from(cell.querySelectorAll(".math"))) {
			if (!(mathElement instanceof HTMLElement)) {
				continue;
			}

			if (normalizeMathElement(mathElement)) {
				hasChanged = true;
			}
		}

		const walker = document.createTreeWalker(
			cell,
			NodeFilter.SHOW_TEXT,
			{
				acceptNode(node) {
					const parentElement = node.parentElement;
					if (
						!parentElement ||
						parentElement.closest("code, pre, mjx-container, .math")
					) {
						return NodeFilter.FILTER_REJECT;
					}

					const text = node.textContent ?? "";
					return hasMathSyntax(text)
						? NodeFilter.FILTER_ACCEPT
						: NodeFilter.FILTER_REJECT;
				},
			},
		);
		const textNodes: Text[] = [];

		let currentNode = walker.nextNode();
		while (currentNode) {
			if (currentNode instanceof Text) {
				textNodes.push(currentNode);
			}
			currentNode = walker.nextNode();
		}

		for (const textNode of textNodes) {
			const originalText = textNode.textContent ?? "";
			const normalizedText = normalizeTableMathLineBreaks(originalText);
			if (normalizedText === originalText) {
				continue;
			}

			textNode.textContent = normalizedText;
			hasChanged = true;
		}
	}

	return hasChanged;
}

export function scheduleDeferredTableMathNormalization(
	owner: {register: (callback: () => void) => void},
	tableEl: HTMLTableElement,
): void {
	const runNormalization = () => {
		if (!tableEl.isConnected) {
			return;
		}

		normalizeTableMathInTable(tableEl);
	};

	queueMicrotask(runNormalization);

	const animationFrameId = window.requestAnimationFrame(() => {
		runNormalization();
	});
	owner.register(() => window.cancelAnimationFrame(animationFrameId));

	for (const delay of DEFERRED_NORMALIZATION_DELAYS) {
		const timeoutId = window.setTimeout(runNormalization, delay);
		owner.register(() => window.clearTimeout(timeoutId));
	}
}

function normalizeSimpleMathCell(
	cell: HTMLTableCellElement,
): boolean {
	if (!hasMathSyntax(cell.innerHTML)) {
		return false;
	}

	const rawSegments: string[] = [];
	for (const node of Array.from(cell.childNodes)) {
		if (node instanceof Text) {
			rawSegments.push(node.textContent ?? "");
			continue;
		}

		if (node instanceof HTMLBRElement) {
			rawSegments.push("<br>");
			continue;
		}

		return false;
	}

	const rawContent = rawSegments.join("");
	const normalizedContent = normalizeTableMathLineBreaks(rawContent);
	if (normalizedContent === rawContent) {
		return false;
	}

	cell.textContent = normalizedContent;
	return true;
}

function normalizeMathElement(
	mathElement: HTMLElement,
): boolean {
	if (mathElement.querySelector("mjx-container")) {
		return false;
	}

	const rawContent = decodeHtmlEntities(mathElement.innerHTML);
	const normalizedContent = normalizeMathLineBreaksInTex(rawContent);
	if (normalizedContent === rawContent) {
		return false;
	}

	mathElement.textContent = normalizedContent;
	return true;
}

function appendCodeSpan(
	source: string,
	cursor: number,
	output: string,
): {output: string; cursor: number} | null {
	const fenceLength = countRepeatedCharacter(source, cursor, "`");
	const closingFence = "`".repeat(fenceLength);
	const closingIndex = source.indexOf(closingFence, cursor + fenceLength);
	if (closingIndex === -1) {
		return null;
	}

	return {
		output: output + source.slice(cursor, closingIndex + fenceLength),
		cursor: closingIndex + fenceLength,
	};
}

function readMathSegment(
	source: string,
	cursor: number,
):
	| {
			open: string;
			content: string;
			close: string;
			endIndex: number;
	  }
	| null {
	if (source.startsWith(BLOCK_MATH_DELIMITER, cursor) && !isEscaped(source, cursor)) {
		const endIndex = findClosingDelimiter(
			source,
			cursor + BLOCK_MATH_DELIMITER.length,
			BLOCK_MATH_DELIMITER,
		);
		if (endIndex !== -1) {
			return {
				open: BLOCK_MATH_DELIMITER,
				content: source.slice(cursor + BLOCK_MATH_DELIMITER.length, endIndex),
				close: BLOCK_MATH_DELIMITER,
				endIndex: endIndex + BLOCK_MATH_DELIMITER.length,
			};
		}
	}

	if (source.startsWith(BLOCK_BRACKET_OPEN, cursor) && !isEscaped(source, cursor)) {
		const endIndex = findClosingDelimiter(
			source,
			cursor + BLOCK_BRACKET_OPEN.length,
			BLOCK_BRACKET_CLOSE,
		);
		if (endIndex !== -1) {
			return {
				open: BLOCK_BRACKET_OPEN,
				content: source.slice(cursor + BLOCK_BRACKET_OPEN.length, endIndex),
				close: BLOCK_BRACKET_CLOSE,
				endIndex: endIndex + BLOCK_BRACKET_CLOSE.length,
			};
		}
	}

	if (source.startsWith(INLINE_PAREN_OPEN, cursor) && !isEscaped(source, cursor)) {
		const endIndex = findClosingDelimiter(
			source,
			cursor + INLINE_PAREN_OPEN.length,
			INLINE_PAREN_CLOSE,
		);
		if (endIndex !== -1) {
			return {
				open: INLINE_PAREN_OPEN,
				content: source.slice(cursor + INLINE_PAREN_OPEN.length, endIndex),
				close: INLINE_PAREN_CLOSE,
				endIndex: endIndex + INLINE_PAREN_CLOSE.length,
			};
		}
	}

	if (
		source[cursor] === INLINE_MATH_DELIMITER &&
		!source.startsWith(BLOCK_MATH_DELIMITER, cursor) &&
		!isEscaped(source, cursor)
	) {
		const endIndex = findClosingInlineDollar(
			source,
			cursor + INLINE_MATH_DELIMITER.length,
		);
		if (endIndex !== -1) {
			return {
				open: INLINE_MATH_DELIMITER,
				content: source.slice(cursor + INLINE_MATH_DELIMITER.length, endIndex),
				close: INLINE_MATH_DELIMITER,
				endIndex: endIndex + INLINE_MATH_DELIMITER.length,
			};
		}
	}

	return null;
}

function findClosingDelimiter(
	source: string,
	startIndex: number,
	delimiter: string,
): number {
	let cursor = startIndex;

	while (cursor < source.length) {
		const index = source.indexOf(delimiter, cursor);
		if (index === -1) {
			return -1;
		}

		if (!isEscaped(source, index)) {
			return index;
		}

		cursor = index + delimiter.length;
	}

	return -1;
}

function findClosingInlineDollar(
	source: string,
	startIndex: number,
): number {
	let cursor = startIndex;

	while (cursor < source.length) {
		const nextIndex = source.indexOf(INLINE_MATH_DELIMITER, cursor);
		if (nextIndex === -1) {
			return -1;
		}

		if (
			!isEscaped(source, nextIndex) &&
			!source.startsWith(BLOCK_MATH_DELIMITER, nextIndex)
		) {
			return nextIndex;
		}

		cursor = nextIndex + INLINE_MATH_DELIMITER.length;
	}

	return -1;
}

function countRepeatedCharacter(
	source: string,
	startIndex: number,
	character: string,
): number {
	let cursor = startIndex;
	while (source[cursor] === character) {
		cursor += 1;
	}

	return cursor - startIndex;
}

function isEscaped(
	source: string,
	index: number,
): boolean {
	let slashCount = 0;
	let cursor = index - 1;

	while (cursor >= 0 && source[cursor] === "\\") {
		slashCount += 1;
		cursor -= 1;
	}

	return slashCount % 2 === 1;
}

function hasMathSyntax(
	source: string,
): boolean {
	return (
		source.includes(INLINE_MATH_DELIMITER) ||
		source.includes(INLINE_PAREN_OPEN) ||
		source.includes(BLOCK_BRACKET_OPEN) ||
		source.includes("\\begin{") ||
		new RegExp(HTML_BREAK_PATTERN).test(source)
	);
}

function decodeHtmlEntities(
	source: string,
): string {
	const element = document.createElement("textarea");
	element.innerHTML = source;
	return element.value;
}

function compactTexWhitespace(
	source: string,
): string {
	return source
		.replace(/\r?\n+/g, " ")
		.replace(/\t+/g, " ")
		.replace(/ {2,}/g, " ")
		.trim();
}
