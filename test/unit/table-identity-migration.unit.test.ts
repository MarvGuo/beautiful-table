import {describe, expect, it} from "vitest";
import {migrateRuntimeStyleToStableId} from "../../src/identity/table-identity-migration";
import {DEFAULT_SETTINGS} from "../../src/plugin/settings";

describe("table identity migration", () => {
	it("does not overwrite an existing stable style during legacy migration", () => {
		const settings = {
			...DEFAULT_SETTINGS,
			defaultStyle: {...DEFAULT_SETTINGS.defaultStyle},
			tableStyles: {
				"Beautiful Table.md::line:4": {
					...DEFAULT_SETTINGS.defaultStyle,
					compact: false,
					borderRadius: 12,
				},
			},
			tableStylesById: {
				"stable-1": {
					...DEFAULT_SETTINGS.defaultStyle,
					compact: true,
					borderRadius: 4,
				},
			},
		};

		expect(
			migrateRuntimeStyleToStableId(settings, "stable-1", [
				"Beautiful Table.md::line:4",
			]),
		).toBe(false);
		expect(settings.tableStylesById["stable-1"]).toMatchObject({
			compact: true,
			borderRadius: 4,
		});
		expect(settings.tableStyles["Beautiful Table.md::line:4"]).toMatchObject({
			compact: false,
			borderRadius: 12,
		});
	});

	it("uses the first matching runtime key and becomes a no-op after migration", () => {
		const settings = {
			...DEFAULT_SETTINGS,
			defaultStyle: {...DEFAULT_SETTINGS.defaultStyle},
			tableStyles: {
				"Beautiful Table.md::pending:0": {
					...DEFAULT_SETTINGS.defaultStyle,
					borderRadius: 10,
				},
				"Beautiful Table.md::0": {
					...DEFAULT_SETTINGS.defaultStyle,
					borderRadius: 14,
				},
			},
			tableStylesById: {},
		};

		expect(
			migrateRuntimeStyleToStableId(settings, "stable-1", [
				"Beautiful Table.md::line:4",
				"Beautiful Table.md::pending:0",
				"Beautiful Table.md::0",
			]),
		).toBe(true);
		expect(settings.tableStylesById["stable-1"]).toMatchObject({
			borderRadius: 10,
		});
		expect(settings.tableStyles["Beautiful Table.md::pending:0"]).toBeUndefined();
		expect(settings.tableStyles["Beautiful Table.md::0"]).toMatchObject({
			borderRadius: 14,
		});

		expect(
			migrateRuntimeStyleToStableId(settings, "stable-1", [
				"Beautiful Table.md::line:4",
				"Beautiful Table.md::pending:0",
				"Beautiful Table.md::0",
			]),
		).toBe(false);
		expect(settings.tableStylesById["stable-1"]).toMatchObject({
			borderRadius: 10,
		});
		expect(settings.tableStyles["Beautiful Table.md::0"]).toMatchObject({
			borderRadius: 14,
		});
	});
});
