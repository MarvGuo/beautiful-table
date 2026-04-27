import {normalizeTableStyle, TableStyleData} from "../styles/table-style";

export interface TableIdentityMigrationSettings {
	defaultStyle: TableStyleData;
	tableStyles: Record<string, TableStyleData>;
	tableStylesById: Record<string, TableStyleData>;
}

export function migrateRuntimeStyleToStableId(
	settings: TableIdentityMigrationSettings,
	stableId: string,
	runtimeKeys: string[],
): boolean {
	if (Object.prototype.hasOwnProperty.call(settings.tableStylesById, stableId)) {
		return false;
	}

	const sourceKey = runtimeKeys.find((runtimeKey) =>
		Object.prototype.hasOwnProperty.call(settings.tableStyles, runtimeKey),
	);
	if (!sourceKey) {
		return false;
	}

	settings.tableStylesById[stableId] = normalizeTableStyle({
		...settings.defaultStyle,
		...settings.tableStyles[sourceKey],
	});
	delete settings.tableStyles[sourceKey];
	return true;
}
