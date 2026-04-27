// @vitest-environment jsdom

import {describe, expect, it} from "vitest";
import {
	removeTransientMeasurementElements,
	withoutObsidianTransientTableClasses,
} from "../../src/styles/transient-measurement-filter";

describe("transient measurement filter", () => {
	it("temporarily removes Obsidian table interaction classes and restores them", () => {
		const table = document.createElement("table");
		table.className = "is-selected";
		const row = table.insertRow();
		const cell = row.insertCell();
		cell.className = "mod-active-col-handle top custom-class";

		const classesDuringMeasurement = withoutObsidianTransientTableClasses(
			table,
			() => ({
				cell: [...cell.classList],
				table: [...table.classList],
			}),
		);

		expect(classesDuringMeasurement.table).toEqual([]);
		expect(classesDuringMeasurement.cell).toEqual(["custom-class"]);
		expect([...table.classList]).toEqual(["is-selected"]);
		expect([...cell.classList]).toEqual([
			"custom-class",
			"mod-active-col-handle",
			"top",
		]);
	});

	it("restores transient classes when measurement throws", () => {
		const table = document.createElement("table");
		const row = table.insertRow();
		const cell = row.insertCell();
		cell.className = "is-selected mod-dragging";

		expect(() =>
			withoutObsidianTransientTableClasses(table, () => {
				throw new Error("boom");
			}),
		).toThrow("boom");
		expect([...cell.classList]).toEqual(["is-selected", "mod-dragging"]);
	});

	it("removes CodeMirror transient editor nodes from measurement clones", () => {
		const root = document.createElement("div");
		root.innerHTML = `
			<span>Stable</span>
			<div class="cm-active cm-line">Editing</div>
			<div class="cm-tooltip">Tooltip</div>
			<span class="cm-formatting">$$</span>
			<span>Text</span>
		`;

		removeTransientMeasurementElements(root);

		expect(root.textContent?.replace(/\s+/g, " ").trim()).toBe("Stable Text");
		expect(root.querySelector(".cm-active.cm-line")).toBeNull();
		expect(root.querySelector(".cm-tooltip")).toBeNull();
		expect(root.querySelector(".cm-formatting")).toBeNull();
	});
});
