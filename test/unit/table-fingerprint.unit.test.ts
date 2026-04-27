// @vitest-environment jsdom

import {describe, expect, it} from "vitest";
import {
	buildTableFingerprint,
	buildTableIdentityDescriptor,
} from "../../src/identity/table-fingerprint";

function createTable(): HTMLTableElement {
	const table = document.createElement("table");
	const headRow = table.insertRow();
	headRow.insertCell().textContent = " Name ";
	headRow.insertCell().textContent = "Status";
	const firstBodyRow = table.insertRow();
	firstBodyRow.insertCell().textContent = " Ada ";
	firstBodyRow.insertCell().textContent = " Done ";
	const secondBodyRow = table.insertRow();
	secondBodyRow.insertCell().textContent = " Grace ";
	secondBodyRow.insertCell().textContent = " Doing ";
	return table;
}

describe("table fingerprint", () => {
	it("builds a normalized descriptor from a DOM table", () => {
		const descriptor = buildTableIdentityDescriptor({
			filePath: "Beautiful Table.md",
			runtimeKey: "Beautiful Table.md::line:4",
			lineStart: 4,
			tableIndex: 0,
			tableEl: createTable(),
		});

		expect(descriptor).toMatchObject({
			filePath: "Beautiful Table.md",
			runtimeKey: "Beautiful Table.md::line:4",
			lineStart: 4,
			tableIndex: 0,
			columnCount: 2,
			rowCount: 3,
			hasHeader: true,
			headerTexts: ["name", "status"],
			sampleRows: [["ada", "done"], ["grace", "doing"]],
		});
	});

	it("builds compact fingerprint keys", () => {
		const descriptor = buildTableIdentityDescriptor({
			filePath: "Beautiful Table.md",
			runtimeKey: "Beautiful Table.md::line:4",
			lineStart: 4,
			tableIndex: 0,
			tableEl: createTable(),
		});
		const fingerprint = buildTableFingerprint(descriptor);

		expect(fingerprint.structureKey).toBe("2|3|header");
		expect(fingerprint.headerKey).toBe("name␟status");
		expect(fingerprint.sampleKey).toContain("ada");
		expect(fingerprint.sampleKey).toContain("grace");
	});
});
