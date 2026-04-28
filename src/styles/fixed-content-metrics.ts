let intrinsicMeasureHost: HTMLDivElement | null = null;
const RESPONSIVE_EMBEDDED_CONTENT_WIDTH_HINT_PX = 180;

export function measureMathContentWidth(cell: HTMLTableCellElement): number {
	const mathElements = Array.from(
		cell.querySelectorAll<HTMLElement>("mjx-container, .math"),
	).filter((element) => {
		if (element.matches(".math") && element.querySelector("mjx-container")) {
			return false;
		}

		return true;
	});

	return mathElements.reduce(
		(totalWidthPx, element) => totalWidthPx + measureMathElementWidth(element),
		0,
	);
}

export function measureEmbeddedContentWidth(cell: HTMLTableCellElement): number {
	const embeddedElements = Array.from(
		cell.querySelectorAll<HTMLElement>("img, svg, canvas, video, iframe"),
	).filter((element) => element.closest("mjx-container, .math") === null);

	const measuredWidthsPx = embeddedElements
		.map((element) => getExplicitEmbeddedContentWidth(element))
		.filter((width) => width > 0);

	return measuredWidthsPx.length > 0 ? Math.max(...measuredWidthsPx) : 0;
}

export function measureResponsiveEmbeddedContentWidth(
	cell: HTMLTableCellElement,
): number {
	const hasResponsiveEmbeddedElement = Array.from(
		cell.querySelectorAll<HTMLElement>("img, svg, canvas, video, iframe"),
	).some(
		(element) =>
			element.closest("mjx-container, .math") === null &&
			getExplicitEmbeddedContentWidth(element) <= 0,
	);

	return hasResponsiveEmbeddedElement ? RESPONSIVE_EMBEDDED_CONTENT_WIDTH_HINT_PX : 0;
}

function getExplicitEmbeddedContentWidth(element: HTMLElement): number {
	const attributeWidthPx = Number.parseFloat(element.getAttribute("width") ?? "");
	if (Number.isFinite(attributeWidthPx) && attributeWidthPx > 0) {
		return attributeWidthPx;
	}

	return Math.max(
		parseIntrinsicCssLength(element.style.width, element),
		parseIntrinsicCssLength(element.style.minWidth, element),
	);
}

function measureMathElementWidth(element: HTMLElement): number {
	const intrinsicWidthPx = Math.max(
		measureIntrinsicElementWidth(element),
		measureIntrinsicStyledWidth(element),
	);
	if (intrinsicWidthPx > 0) {
		return intrinsicWidthPx;
	}

	return measureRenderedElementWidth(element);
}

function measureIntrinsicElementWidth(element: HTMLElement): number {
	const host = getIntrinsicMeasureHost();
	if (!host) {
		return 0;
	}

	const measurementWrapper = document.createElement("div");
	measurementWrapper.style.position = "absolute";
	measurementWrapper.style.left = "-99999px";
	measurementWrapper.style.top = "0";
	measurementWrapper.style.visibility = "hidden";
	measurementWrapper.style.pointerEvents = "none";
	measurementWrapper.style.width = "max-content";
	measurementWrapper.style.maxWidth = "none";
	measurementWrapper.style.minWidth = "0";
	measurementWrapper.style.whiteSpace = "nowrap";
	measurementWrapper.style.display = "inline-block";
	const clone = element.cloneNode(true);
	if (!(clone instanceof HTMLElement)) {
		return 0;
	}

	clone.style.width = "auto";
	clone.style.maxWidth = "none";
	clone.style.minWidth = "0";
	clone.style.display = "inline-block";
	measurementWrapper.append(clone);
	host.append(measurementWrapper);

	const rectWidthPx = clone.getBoundingClientRect().width;
	const scrollWidthPx = clone.scrollWidth;
	const clientWidthPx = clone.clientWidth;
	const measuredWidthPx = Math.max(
		Number.isFinite(rectWidthPx) ? rectWidthPx : 0,
		Number.isFinite(scrollWidthPx) ? scrollWidthPx : 0,
		Number.isFinite(clientWidthPx) ? clientWidthPx : 0,
	);

	measurementWrapper.remove();
	return measuredWidthPx;
}

function measureIntrinsicStyledWidth(element: HTMLElement): number {
	let widestWidthPx = 0;

	for (const candidate of [
		element,
		...Array.from(element.querySelectorAll<HTMLElement>("*")),
	]) {
		widestWidthPx = Math.max(
			widestWidthPx,
			parseIntrinsicCssLength(candidate.style.width, candidate),
			parseIntrinsicCssLength(candidate.style.minWidth, candidate),
		);
	}

	return widestWidthPx;
}

function measureRenderedElementWidth(element: HTMLElement): number {
	const rectWidthPx = element.getBoundingClientRect().width;
	const scrollWidthPx = element.scrollWidth;
	const clientWidthPx = element.clientWidth;

	return Math.max(
		Number.isFinite(rectWidthPx) ? rectWidthPx : 0,
		Number.isFinite(scrollWidthPx) ? scrollWidthPx : 0,
		Number.isFinite(clientWidthPx) ? clientWidthPx : 0,
	);
}

function parseIntrinsicCssLength(rawValue: string, contextElement: HTMLElement): number {
	const normalizedValue = rawValue.trim().toLowerCase();
	if (!normalizedValue) {
		return 0;
	}

	const parsedValue = Number.parseFloat(normalizedValue);
	if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
		return 0;
	}

	if (normalizedValue.endsWith("px")) {
		return parsedValue;
	}

	if (normalizedValue.endsWith("em")) {
		return parsedValue * getFontSizePx(contextElement);
	}

	if (normalizedValue.endsWith("rem")) {
		return parsedValue * getRootFontSizePx();
	}

	return 0;
}

function getFontSizePx(element: HTMLElement): number {
	const fontSizePx = Number.parseFloat(window.getComputedStyle(element).fontSize);
	return Number.isFinite(fontSizePx) && fontSizePx > 0 ? fontSizePx : 16;
}

function getRootFontSizePx(): number {
	const rootElement = document.documentElement;
	const fontSizePx = rootElement
		? Number.parseFloat(window.getComputedStyle(rootElement).fontSize)
		: Number.NaN;

	return Number.isFinite(fontSizePx) && fontSizePx > 0 ? fontSizePx : 16;
}

function getIntrinsicMeasureHost(): HTMLDivElement | null {
	if (typeof document === "undefined" || !document.body) {
		return null;
	}

	if (intrinsicMeasureHost?.isConnected) {
		return intrinsicMeasureHost;
	}

	intrinsicMeasureHost = document.createElement("div");
	intrinsicMeasureHost.style.position = "absolute";
	intrinsicMeasureHost.style.left = "-99999px";
	intrinsicMeasureHost.style.top = "0";
	intrinsicMeasureHost.style.visibility = "hidden";
	intrinsicMeasureHost.style.pointerEvents = "none";
	intrinsicMeasureHost.style.width = "0";
	intrinsicMeasureHost.style.height = "0";
	intrinsicMeasureHost.style.overflow = "hidden";
	document.body.append(intrinsicMeasureHost);
	return intrinsicMeasureHost;
}
