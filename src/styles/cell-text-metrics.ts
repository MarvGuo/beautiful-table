export function normalizeText(text: string): string {
	return text.replace(/\t/g, "    ").replace(/\s+/g, " ").trim();
}

export function getVisualLength(text: string): number {
	let visualLength = 0;

	for (const character of text.replace(/\t/g, "    ")) {
		if (character === "\n" || character === "\r") {
			continue;
		}

		visualLength += isWideCharacter(character) ? 2 : 1;
	}

	return visualLength;
}

export function getLongestAtomicLength(text: string): number {
	const atomicSegments = getAtomicSegments(text);
	return atomicSegments.length > 0
		? Math.max(...atomicSegments.map((segment) => getVisualLength(segment)))
		: 0;
}

export function getWrapFriendlyLength(text: string, longestAtomLength: number): number {
	const visualLength = getVisualLength(text);
	if (visualLength <= longestAtomLength) {
		return visualLength;
	}

	return Math.max(
		longestAtomLength,
		Math.ceil(Math.sqrt(visualLength * Math.max(longestAtomLength, 1))),
	);
}

export function getAtomicSegments(text: string): string[] {
	const normalizedText = normalizeText(text);
	if (!normalizedText) {
		return [];
	}

	if (isNumericLike(normalizedText)) {
		return [normalizedText];
	}

	if (looksLikeCodePathOrUrl(normalizedText)) {
		return normalizedText
			.split(/[\s/\\._-]+/)
			.map((segment) => segment.trim())
			.filter((segment) => segment.length > 0);
	}

	const atomicSegments: string[] = [];
	let currentAsciiRun = "";

	for (const character of normalizedText) {
		if (/\s/.test(character) || isPreferredBreakPunctuation(character)) {
			pushIfPresent(atomicSegments, currentAsciiRun);
			currentAsciiRun = "";
			continue;
		}

		if (isWideCharacter(character)) {
			pushIfPresent(atomicSegments, currentAsciiRun);
			currentAsciiRun = "";
			atomicSegments.push(character);
			continue;
		}

		currentAsciiRun += character;
	}

	pushIfPresent(atomicSegments, currentAsciiRun);
	return atomicSegments;
}

export function looksLikeCodePathOrUrl(text: string): boolean {
	return /(https?:\/\/|www\.|[\\/]|[_-]|::|=>|==|!=|<=|>=|\.[A-Za-z0-9])/.test(text);
}

export function looksLikeUrl(text: string): boolean {
	return /^(https?:\/\/|www\.)\S+$/i.test(text);
}

export function looksLikeDateLike(text: string): boolean {
	return /^\d{4}[-/]\d{1,2}[-/]\d{1,2}(?:\s+\d{1,2}:\d{2})?$/.test(text);
}

export function isNumericLike(text: string): boolean {
	return /^[+-]?(?:\d+[,_\d]*|\d*\.\d+)(?:%|[a-zA-Z]+)?$/.test(text);
}

function isPreferredBreakPunctuation(character: string): boolean {
	return /[，。；：！？、,.!?;:()[\]{}（）【】]/.test(character);
}

function isWideCharacter(character: string): boolean {
	const codePoint = character.codePointAt(0);
	if (codePoint === undefined) {
		return false;
	}

	return (
		(codePoint >= 0x1100 && codePoint <= 0x115f) ||
		(codePoint >= 0x2e80 && codePoint <= 0xa4cf) ||
		(codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
		(codePoint >= 0xf900 && codePoint <= 0xfaff) ||
		(codePoint >= 0xfe10 && codePoint <= 0xfe6f) ||
		(codePoint >= 0xff01 && codePoint <= 0xff60) ||
		(codePoint >= 0xffe0 && codePoint <= 0xffe6)
	);
}

function pushIfPresent(values: string[], value: string): void {
	const normalizedValue = value.trim();
	if (normalizedValue.length > 0) {
		values.push(normalizedValue);
	}
}
