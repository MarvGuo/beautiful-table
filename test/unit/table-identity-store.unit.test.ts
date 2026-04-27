import {describe, expect, it} from "vitest";
import {BeautifulTableIdentityStore} from "../../src/identity/table-identity-store";
import {DEFAULT_SETTINGS} from "../../src/plugin/settings";
import type {TableIdentityDescriptor} from "../../src/identity/table-identity-types";

function createDescriptor(
	patch: Partial<TableIdentityDescriptor> = {},
): TableIdentityDescriptor {
	return {
		filePath: "Beautiful Table.md",
		runtimeKey: "Beautiful Table.md::line:4",
		lineStart: 4,
		tableIndex: 0,
		columnCount: 2,
		rowCount: 3,
		hasHeader: true,
		headerTexts: ["name", "status"],
		sampleRows: [["ada", "done"], ["grace", "doing"]],
		contextAnchor: {
			headingKey: "",
			previousTextKey: "",
			nextTextKey: "",
			previousTableKey: "",
			nextTableKey: "",
		},
		...patch,
	};
}

describe("table identity store", () => {
	it("creates and updates identity records", () => {
		const settings = {
			...DEFAULT_SETTINGS,
			defaultStyle: {...DEFAULT_SETTINGS.defaultStyle},
			tableStyles: {},
			tableStylesById: {},
			tableIdentityRecords: [],
		};
		const store = new BeautifulTableIdentityStore(() => settings, () => "stable-1");

		const created = store.resolveDescriptor(createDescriptor());
		expect(created.stableId).toBe("stable-1");
		expect(settings.tableIdentityRecords).toHaveLength(1);

		const moved = store.resolveDescriptor(
			createDescriptor({
				runtimeKey: "Beautiful Table.md::line:12",
				lineStart: 12,
				tableIndex: 1,
			}),
		);
		expect(moved.stableId).toBe("stable-1");
		expect(settings.tableIdentityRecords).toHaveLength(1);
		expect(settings.tableIdentityRecords[0]?.lastLineStart).toBe(12);
	});

	it("does not refresh a matched record when the reuse confidence is only a weak fingerprint fallback", () => {
		const settings = {
			...DEFAULT_SETTINGS,
			defaultStyle: {...DEFAULT_SETTINGS.defaultStyle},
			tableStyles: {},
			tableStylesById: {},
			tableIdentityRecords: [],
		};
		const store = new BeautifulTableIdentityStore(() => settings, () => "stable-new");

		const created = store.resolveDescriptor(createDescriptor());
		expect(created.stableId).toBe("stable-new");
		expect(settings.tableIdentityRecords[0]?.lastLineStart).toBe(4);

		const weakFingerprintReuse = store.resolveDescriptor(
			createDescriptor({
				runtimeKey: "Beautiful Table.md::line:40",
				lineStart: 40,
				tableIndex: 0,
			}),
		);

		expect(weakFingerprintReuse.stableId).toBe("stable-new");
		expect(weakFingerprintReuse.matchedBy).toBe("fingerprint");
		expect(weakFingerprintReuse.confidence).toBe(0.75);
		expect(settings.tableIdentityRecords[0]?.lastLineStart).toBe(4);
		expect(settings.tableIdentityRecords[0]?.lastTableIndex).toBe(0);
	});

	it("migrates legacy runtime styles into stable style storage", () => {
		const settings = {
			...DEFAULT_SETTINGS,
			defaultStyle: {...DEFAULT_SETTINGS.defaultStyle},
			tableStyles: {
				"Beautiful Table.md::line:4": {
					...DEFAULT_SETTINGS.defaultStyle,
					compact: false,
				},
			},
			tableStylesById: {},
			tableIdentityRecords: [],
		};
		const store = new BeautifulTableIdentityStore(() => settings, () => "stable-1");

		expect(
			store.migrateLegacyStyle("stable-1", ["Beautiful Table.md::line:4"]),
		).toBe(true);
		expect(settings.tableStylesById["stable-1"]?.compact).toBe(false);
		expect(settings.tableStyles["Beautiful Table.md::line:4"]).toBeUndefined();
	});
});
