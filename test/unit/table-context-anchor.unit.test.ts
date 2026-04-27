import {Text} from "@codemirror/state";
import {describe, expect, it} from "vitest";
import {buildMarkdownTableContextAnchor} from "../../src/identity/table-context-anchor";
import {getMarkdownTableBlocks} from "../../src/markdown/markdown-table";

describe("table context anchor", () => {
	it("captures nearby headings and surrounding text blocks", () => {
		const doc = Text.of([
			"# Project",
			"",
			"First section",
			"",
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"Second section",
			"",
			"| owner | squad |",
			"| --- | --- |",
			"| ada | platform |",
		]);
		const blocks = getMarkdownTableBlocks(doc);

		const firstAnchor = buildMarkdownTableContextAnchor(doc, blocks, blocks[0]!);
		const secondAnchor = buildMarkdownTableContextAnchor(doc, blocks, blocks[1]!);

		expect(firstAnchor).toMatchObject({
			headingKey: "project",
			previousTextKey: "first section",
			nextTextKey: "second section",
			previousTableKey: "",
		});
		expect(secondAnchor).toMatchObject({
			headingKey: "project",
			previousTextKey: "second section",
			nextTextKey: "",
		});
	});

	it("includes neighboring table summaries as anchor keys", () => {
		const doc = Text.of([
			"| task | status |",
			"| --- | --- |",
			"| alpha | doing |",
			"",
			"Between",
			"",
			"| owner | squad |",
			"| --- | --- |",
			"| ada | platform |",
			"",
			"| region | lead |",
			"| --- | --- |",
			"| east | grace |",
		]);
		const blocks = getMarkdownTableBlocks(doc);

		const middleAnchor = buildMarkdownTableContextAnchor(doc, blocks, blocks[1]!);

		expect(middleAnchor.previousTableKey).toContain("task␟status");
		expect(middleAnchor.previousTableKey).toContain("alpha");
		expect(middleAnchor.nextTableKey).toContain("region␟lead");
		expect(middleAnchor.nextTableKey).toContain("east");
	});
});
