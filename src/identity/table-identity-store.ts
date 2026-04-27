import type {MyPluginSettings} from "../plugin/settings";
import {
	createIdentityRecordFromDescriptor,
	refreshIdentityRecordFromDescriptor,
	resolveTableIdentity,
} from "./table-identity-resolver";
import {migrateRuntimeStyleToStableId} from "./table-identity-migration";
import type {
	TableIdentityDescriptor,
	TableIdentityRecord,
	TableIdentityResolveResult,
	TableStableId,
} from "./table-identity-types";
import {createTableStableId} from "./table-identity-utils";

export class BeautifulTableIdentityStore {
	private readonly missingStableIdsByFilePath = new Map<string, Set<TableStableId>>();

	constructor(
		private readonly getSettings: () => MyPluginSettings,
		private readonly createStableId: () => TableStableId = () => createTableStableId(),
	) {}

	getRecords(): TableIdentityRecord[] {
		return this.getSettings().tableIdentityRecords;
	}

	getRecordsForFile(filePath: string): TableIdentityRecord[] {
		return this.getRecords().filter((record) => record.filePath === filePath);
	}

	resolveDescriptor(
		descriptor: TableIdentityDescriptor,
		options: {
			reservedStableIds?: ReadonlySet<TableStableId>;
			preferredStableId?: TableStableId;
		} = {},
	): TableIdentityResolveResult {
		const result = resolveTableIdentity(descriptor, this.getRecords(), {
			createStableId: this.createStableId,
			reservedStableIds: options.reservedStableIds,
			preferredStableId: options.preferredStableId,
			missingStableIds: this.missingStableIdsByFilePath.get(descriptor.filePath),
		});
		const existingRecord = this.getRecords().find(
			(record) => record.stableId === result.stableId,
		);

		if (existingRecord && shouldRefreshIdentityRecord(result)) {
			refreshIdentityRecordFromDescriptor(existingRecord, descriptor);
		} else if (!existingRecord) {
			this.getRecords().push(
				createIdentityRecordFromDescriptor(descriptor, result.stableId),
			);
		}

		return result;
	}

	markMissingStableId(filePath: string, stableId: TableStableId): void {
		if (!this.missingStableIdsByFilePath.has(filePath)) {
			this.missingStableIdsByFilePath.set(filePath, new Set());
		}

		this.missingStableIdsByFilePath.get(filePath)?.add(stableId);
	}

	clearMissingStableId(filePath: string, stableId: TableStableId): void {
		const stableIds = this.missingStableIdsByFilePath.get(filePath);
		if (!stableIds) {
			return;
		}

		stableIds.delete(stableId);
		if (stableIds.size === 0) {
			this.missingStableIdsByFilePath.delete(filePath);
		}
	}

	migrateLegacyStyle(
		stableId: TableStableId,
		runtimeKeys: string[],
	): boolean {
		return migrateRuntimeStyleToStableId(this.getSettings(), stableId, runtimeKeys);
	}
}

function shouldRefreshIdentityRecord(
	result: TableIdentityResolveResult,
): boolean {
	return result.matchedBy !== "fingerprint" || result.confidence >= 0.8;
}
