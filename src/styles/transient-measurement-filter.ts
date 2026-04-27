const OBSIDIAN_TRANSIENT_TABLE_CLASSES = [
	"is-selected",
	"is-dragging",
	"mod-active-row-handle",
	"mod-active-col-handle",
	"mod-dragging",
	"start",
	"end",
	"top",
	"bottom",
] as const;

const OBSIDIAN_TRANSIENT_MEASUREMENT_SELECTORS = [
	".cm-active.cm-line",
	".cm-line.cm-active",
	".cm-editor",
	".cm-scroller",
	".cm-content",
	".cm-cursor",
	".cm-selectionLayer",
	".cm-tooltip",
	".cm-widgetBuffer",
	".cm-formatting",
] as const;

export function withoutObsidianTransientTableClasses<T>(
	tableEl: HTMLTableElement,
	measure: () => T,
): T {
	const changedElements: Array<{
		classNames: string[];
		element: Element;
	}> = [];

	for (const element of [
		tableEl,
		...Array.from(tableEl.querySelectorAll("*")),
	]) {
		const classNames = OBSIDIAN_TRANSIENT_TABLE_CLASSES.filter((className) =>
			element.classList.contains(className),
		);
		if (classNames.length === 0) {
			continue;
		}

		changedElements.push({classNames, element});
		element.classList.remove(...classNames);
	}

	try {
		return measure();
	} finally {
		for (const {classNames, element} of changedElements) {
			element.classList.add(...classNames);
		}
	}
}

export function removeTransientMeasurementElements(root: HTMLElement): void {
	for (const selector of OBSIDIAN_TRANSIENT_MEASUREMENT_SELECTORS) {
		for (const element of Array.from(root.querySelectorAll(selector))) {
			element.remove();
		}
	}
}
