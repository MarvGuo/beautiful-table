import {describe, expect, it} from "vitest";
import {
	createIdentityRecordFromDescriptor,
	resolveTableIdentity,
} from "../../src/identity/table-identity-resolver";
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

describe("table identity resolver", () => {
	it("reuses the stable id for exact line matches", () => {
		const descriptor = createDescriptor();
		const record = createIdentityRecordFromDescriptor(descriptor, "stable-1", 1);

		const result = resolveTableIdentity(descriptor, [record], {
			createStableId: () => "stable-new",
		});

		expect(result).toMatchObject({
			stableId: "stable-1",
			matchedBy: "line-exact",
			confidence: 1,
		});
	});

	it("falls back to fingerprint matching when the table moves", () => {
		const oldDescriptor = createDescriptor();
		const movedDescriptor = createDescriptor({
			runtimeKey: "Beautiful Table.md::line:12",
			lineStart: 12,
			tableIndex: 1,
		});
		const record = createIdentityRecordFromDescriptor(oldDescriptor, "stable-1", 1);

		const result = resolveTableIdentity(movedDescriptor, [record], {
			createStableId: () => "stable-new",
		});

		expect(result.stableId).toBe("stable-1");
		expect(result.matchedBy).toBe("fingerprint");
		expect(result.confidence).toBeGreaterThanOrEqual(0.75);
	});

	it("ignores an exact-line record when its fingerprint no longer matches", () => {
		const firstRecord = createIdentityRecordFromDescriptor(
			createDescriptor({
				runtimeKey: "Beautiful Table.md::line:4",
				lineStart: 4,
				tableIndex: 0,
				headerTexts: ["project", "status"],
				sampleRows: [["alpha", "doing"]],
			}),
			"stable-1",
			1,
		);
		const secondRecord = createIdentityRecordFromDescriptor(
			createDescriptor({
				runtimeKey: "Beautiful Table.md::line:8",
				lineStart: 8,
				tableIndex: 1,
				headerTexts: ["owner", "team"],
				sampleRows: [["ada", "platform"]],
			}),
			"stable-2",
			1,
		);
		const movedFirstDescriptor = createDescriptor({
			runtimeKey: "Beautiful Table.md::line:8",
			lineStart: 8,
			tableIndex: 1,
			headerTexts: ["project", "status"],
			sampleRows: [["alpha", "doing"]],
		});

		const result = resolveTableIdentity(
			movedFirstDescriptor,
			[firstRecord, secondRecord],
			{
				createStableId: () => "stable-new",
			},
		);

		expect(result.stableId).toBe("stable-1");
		expect(result.matchedBy).toBe("fingerprint");
		expect(result.confidence).toBeGreaterThanOrEqual(0.75);
	});

	it("creates a new stable id when multiple candidates are equally plausible", () => {
		const descriptor = createDescriptor({
			runtimeKey: "Beautiful Table.md::line:40",
			lineStart: 40,
		});
		const firstRecord = createIdentityRecordFromDescriptor(
			createDescriptor({
				runtimeKey: "Beautiful Table.md::line:4",
				lineStart: 4,
			}),
			"stable-1",
			1,
		);
		const secondRecord = createIdentityRecordFromDescriptor(
			createDescriptor({
				runtimeKey: "Beautiful Table.md::line:12",
				lineStart: 12,
			}),
			"stable-2",
			1,
		);

		const result = resolveTableIdentity(descriptor, [firstRecord, secondRecord], {
			createStableId: () => "stable-new",
		});

		expect(result).toMatchObject({
			stableId: "stable-new",
			matchedBy: "new",
			confidence: 1,
		});
		expect(result.debugScores).toHaveLength(2);
	});

	it("does not reuse a stable id that is already reserved in the current sync pass", () => {
		const record = createIdentityRecordFromDescriptor(
			createDescriptor(),
			"stable-1",
			1,
		);
		const duplicateDescriptor = createDescriptor({
			runtimeKey: "Beautiful Table.md::line:12",
			lineStart: 12,
			tableIndex: 1,
		});

		const result = resolveTableIdentity(duplicateDescriptor, [record], {
			createStableId: () => "stable-new",
			reservedStableIds: new Set(["stable-1"]),
		});

		expect(result).toMatchObject({
			stableId: "stable-new",
			matchedBy: "new",
			confidence: 1,
		});
	});

	it("prefers the candidate whose nearby context anchors match", () => {
		const firstRecord = createIdentityRecordFromDescriptor(
			createDescriptor({
				runtimeKey: "Beautiful Table.md::line:4",
				lineStart: 4,
				tableIndex: 0,
				contextAnchor: {
					headingKey: "project",
					previousTextKey: "first section",
					nextTextKey: "middle section",
					previousTableKey: "",
					nextTableKey: "",
				},
			}),
			"stable-1",
			1,
		);
		const secondRecord = createIdentityRecordFromDescriptor(
			createDescriptor({
				runtimeKey: "Beautiful Table.md::line:12",
				lineStart: 12,
				tableIndex: 1,
				contextAnchor: {
					headingKey: "project",
					previousTextKey: "middle section",
					nextTextKey: "tail",
					previousTableKey: "",
					nextTableKey: "",
				},
			}),
			"stable-2",
			1,
		);
		const movedDescriptor = createDescriptor({
			runtimeKey: "Beautiful Table.md::line:6",
			lineStart: 6,
			tableIndex: 0,
			contextAnchor: {
				headingKey: "project",
				previousTextKey: "middle section",
				nextTextKey: "tail",
				previousTableKey: "",
				nextTableKey: "",
			},
		});

		const result = resolveTableIdentity(movedDescriptor, [firstRecord, secondRecord], {
			createStableId: () => "stable-new",
		});

		expect(result.stableId).toBe("stable-2");
		expect(result.matchedBy).toBe("line-near");
		expect(result.confidence).toBe(1);
	});

	it("creates a new stable id when exact-line and anchor matches remain too close", () => {
		const firstRecord = createIdentityRecordFromDescriptor(
			createDescriptor({
				runtimeKey: "Beautiful Table.md::line:8",
				lineStart: 8,
				tableIndex: 0,
				contextAnchor: {
					headingKey: "project",
					previousTextKey: "first section",
					nextTextKey: "middle section",
					previousTableKey: "",
					nextTableKey: "",
				},
			}),
			"stable-1",
			1,
		);
		const secondRecord = createIdentityRecordFromDescriptor(
			createDescriptor({
				runtimeKey: "Beautiful Table.md::line:12",
				lineStart: 12,
				tableIndex: 1,
				contextAnchor: {
					headingKey: "project",
					previousTextKey: "middle section",
					nextTextKey: "tail",
					previousTableKey: "",
					nextTableKey: "",
				},
			}),
			"stable-2",
			1,
		);
		const movedDescriptor = createDescriptor({
			runtimeKey: "Beautiful Table.md::line:8",
			lineStart: 8,
			tableIndex: 0,
			contextAnchor: {
				headingKey: "project",
				previousTextKey: "middle section",
				nextTextKey: "tail",
				previousTableKey: "",
				nextTableKey: "",
			},
		});

		const result = resolveTableIdentity(movedDescriptor, [firstRecord, secondRecord], {
			createStableId: () => "stable-new",
		});

		expect(result.stableId).toBe("stable-new");
		expect(result.matchedBy).toBe("new");
		expect(result.confidence).toBe(1);
	});

	it("creates a new stable id when an exact-line twin loses its specific context anchors", () => {
		const originalRecord = createIdentityRecordFromDescriptor(
			createDescriptor({
				runtimeKey: "Beautiful Table.md::line:4",
				lineStart: 4,
				tableIndex: 0,
				sampleRows: [["alpha", "doing"]],
				contextAnchor: {
					headingKey: "project",
					previousTextKey: "",
					nextTextKey: "original tail note",
					previousTableKey: "",
					nextTableKey: "owner\u241fsquad\u241eada\u241fplatform",
				},
			}),
			"stable-1",
			1,
		);
		const prependedTwinDescriptor = createDescriptor({
			runtimeKey: "Beautiful Table.md::line:4",
			lineStart: 4,
			tableIndex: 0,
			sampleRows: [["alpha", "todo"]],
			contextAnchor: {
				headingKey: "project",
				previousTextKey: "",
				nextTextKey: "",
				previousTableKey: "",
				nextTableKey: "task\u241fstatus\u241ealpha\u241fdoing",
			},
		});

		const result = resolveTableIdentity(prependedTwinDescriptor, [originalRecord], {
			createStableId: () => "stable-new",
		});

		expect(result.stableId).toBe("stable-new");
		expect(result.matchedBy).toBe("new");
		expect(result.confidence).toBe(1);
	});

	it("prefers the existing stable id when the same live widget remains bound", () => {
		const firstRecord = createIdentityRecordFromDescriptor(
			createDescriptor({
				runtimeKey: "Beautiful Table.md::line:4",
				lineStart: 4,
				tableIndex: 0,
			}),
			"stable-1",
			1,
		);
		const secondRecord = createIdentityRecordFromDescriptor(
			createDescriptor({
				runtimeKey: "Beautiful Table.md::line:8",
				lineStart: 8,
				tableIndex: 1,
			}),
			"stable-2",
			1,
		);
		const movedSecondDescriptor = createDescriptor({
			runtimeKey: "Beautiful Table.md::line:4",
			lineStart: 4,
			tableIndex: 0,
		});

		const result = resolveTableIdentity(
			movedSecondDescriptor,
			[firstRecord, secondRecord],
			{
				createStableId: () => "stable-new",
				preferredStableId: "stable-2",
			},
		);

		expect(result.stableId).toBe("stable-2");
		expect(result.matchedBy).toBe("line-near");
		expect(result.confidence).toBeGreaterThanOrEqual(0.9);
	});
});
