import {describe, expect, it, vi} from "vitest";
import {BeautifulTableStyleStore} from "../../src/core/table-style-store";

describe("table style store", () => {
	it("loads mixed legacy and stable settings with normalized defaults", async () => {
		const host = {
			loadData: vi.fn(async () => ({
				defaultStyle: {
					compact: false,
					borderRadius: -6,
					columnWidths: ["80", "bad"],
				},
				tableStyles: {
					"Beautiful Table.md::0": {
						compact: false,
						columnWidths: ["90", "broken"],
					},
				},
				tableStylesById: {
					"stable-1": {
						borderRadius: -4,
						columnWidths: ["120.4px", "invalid"],
					},
				},
				tableIdentityRecords: [
					{
						stableId: "stable-1",
						filePath: "Beautiful Table.md",
						headerTexts: ["Name", null],
						fingerprint: {},
					},
					{
						filePath: "Broken.md",
					},
				],
			})),
			saveData: vi.fn(async () => undefined),
		};
		const store = new BeautifulTableStyleStore(host);

		await store.loadSettings();

		expect(store.settings.language).toBe("zh");
		expect(store.settings.enableTableMathOptimization).toBe(true);
		expect(store.settings.enableDebugLogging).toBe(false);
		expect(store.settings.defaultStyle).toMatchObject({
			compact: false,
			borderRadius: 0,
			columnWidths: ["80px", ""],
		});
		expect(store.settings.tableStyles["Beautiful Table.md::0"]).toMatchObject({
			compact: false,
			columnWidths: ["90px", ""],
		});
		expect(store.settings.tableStylesById["stable-1"]).toMatchObject({
			borderRadius: 0,
			columnWidths: ["120px", ""],
		});
		expect(store.settings.tableIdentityRecords).toHaveLength(1);
		expect(store.settings.tableIdentityRecords[0]).toMatchObject({
			stableId: "stable-1",
			filePath: "Beautiful Table.md",
			lastRuntimeKey: "",
			lastLineStart: -1,
			lastTableIndex: -1,
			headerTexts: ["Name", ""],
			fingerprint: {
				headerKey: "",
				sampleKey: "",
				structureKey: "",
			},
		});
	});

	it("treats stable storage as authoritative when legacy entries still exist", async () => {
		const sharedKey = "Beautiful Table.md::line:4";
		const host = {
			loadData: vi.fn(async () => ({
				tableStyles: {
					[sharedKey]: {
						compact: false,
						borderRadius: 14,
						columnWidths: ["200px", "100px"],
					},
				},
				tableStylesById: {
					[sharedKey]: {
						compact: true,
						borderRadius: 6,
						columnWidths: ["120px", "180px"],
					},
				},
			})),
			saveData: vi.fn(async () => undefined),
		};
		const store = new BeautifulTableStyleStore(host);

		await store.loadSettings();

		expect(store.hasLegacyStyleState(sharedKey)).toBe(true);
		expect(store.hasStyleState(sharedKey)).toBe(true);
		expect(store.getResolvedStyle(sharedKey)).toMatchObject({
			compact: true,
			borderRadius: 6,
			columnWidths: ["120px", "180px"],
		});
	});

	it("loads disabled table math optimization from persisted settings", async () => {
		const host = {
			loadData: vi.fn(async () => ({
				enableTableMathOptimization: false,
			})),
			saveData: vi.fn(async () => undefined),
		};
		const store = new BeautifulTableStyleStore(host);

		await store.loadSettings();

		expect(store.settings.enableTableMathOptimization).toBe(false);
	});

	it("does not shrink automatically measured widths during later syncs", async () => {
		const host = {
			loadData: vi.fn(async () => ({})),
			saveData: vi.fn(async () => undefined),
		};
		const store = new BeautifulTableStyleStore(host);
		await store.loadSettings();

		store.resetTableStyleState("stable-staff", ["180px", "120px", "260px"]);

		expect(
			store.syncAutoColumnWidthsIfUnmodified(
				"stable-staff",
				["140px", "100px", "180px"],
			),
		).toBe(false);
		expect(store.getResolvedStyle("stable-staff").columnWidths).toEqual([
			"180px",
			"120px",
			"260px",
		]);
	});

	it("only expands automatically measured widths and keeps other columns stable", async () => {
		const host = {
			loadData: vi.fn(async () => ({})),
			saveData: vi.fn(async () => undefined),
		};
		const store = new BeautifulTableStyleStore(host);
		await store.loadSettings();

		store.resetTableStyleState("stable-formula", ["80px", "160px"]);

		expect(
			store.syncAutoColumnWidthsIfUnmodified(
				"stable-formula",
				["220px", "120px"],
			),
		).toBe(true);
		expect(store.getResolvedStyle("stable-formula").columnWidths).toEqual([
			"220px",
			"160px",
		]);
	});

	it("does not auto-expand widths after column order remapping until reset", async () => {
		const host = {
			loadData: vi.fn(async () => ({})),
			saveData: vi.fn(async () => undefined),
		};
		const store = new BeautifulTableStyleStore(host);
		await store.loadSettings();

		store.resetTableStyleState("stable-reordered", ["100px", "200px", "300px"]);
		store.remapColumnStyleState("stable-reordered", [1, 0, 2]);

		expect(store.getResolvedStyle("stable-reordered").columnWidths).toEqual([
			"200px",
			"100px",
			"300px",
		]);
		expect(
			store.syncAutoColumnWidthsIfUnmodified(
				"stable-reordered",
				["240px", "180px", "320px"],
			),
		).toBe(false);
		expect(store.getResolvedStyle("stable-reordered").columnWidths).toEqual([
			"200px",
			"100px",
			"300px",
		]);

		store.resetTableStyleState("stable-reordered", ["200px", "100px", "300px"]);
		expect(
			store.syncAutoColumnWidthsIfUnmodified(
				"stable-reordered",
				["240px", "180px", "320px"],
			),
		).toBe(true);
		expect(store.getResolvedStyle("stable-reordered").columnWidths).toEqual([
			"240px",
			"180px",
			"320px",
		]);
	});

});
