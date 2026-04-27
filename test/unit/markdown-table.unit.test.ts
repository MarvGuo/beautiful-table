import {Text} from "@codemirror/state";
import {describe, expect, it} from "vitest";
import {
	getMarkdownTableColumnSignatures,
	getMarkdownTableBlockAtLine,
	getMarkdownTableBlocks,
	moveMarkdownTableColumn,
	remapMarkdownTableColumns,
} from "../../src/markdown/markdown-table";

function createDoc(source: string): Text {
	return Text.of(source.split("\n"));
}

describe("markdown-table", () => {
	it("detects markdown table blocks and column counts", () => {
		const source = [
			"# Tables",
			"| Name | Age |",
			"| --- | --- |",
			"| Ada | 36 |",
			"",
			"| Task | Status | Priority |",
			"| --- | --- | --- |",
			"| Refactor | Done | High |",
		].join("\n");

		const blocks = getMarkdownTableBlocks(createDoc(source));

		expect(blocks).toHaveLength(2);
		expect(blocks[0]).toMatchObject({
			index: 0,
			startLine: 2,
			endLine: 4,
			columnCount: 2,
		});
		expect(blocks[1]).toMatchObject({
			index: 1,
			startLine: 6,
			endLine: 8,
			columnCount: 3,
		});
		expect(getMarkdownTableBlockAtLine(blocks, 7)).toMatchObject({
			index: 1,
			startLine: 6,
			endLine: 8,
		});
	});

	it("moves a column while preserving escaped pipes and code spans", () => {
		const source = [
			"| Name | Note | Count |",
			"| :--- | ---: | :---: |",
			"| Alpha | escaped \\| pipe | 1 |",
			"| Beta | `a|b` | 2 |",
		].join("\n");

		const result = moveMarkdownTableColumn(source, 0, 1, 0);

		expect(result).not.toBeNull();
		expect(result?.replacement).toBe(
			[
				"| Note | Name | Count |",
				"| ---: | :--- | :---: |",
				"| escaped \\| pipe | Alpha | 1 |",
				"| `a|b` | Beta | 2 |",
			].join("\n"),
		);
		expect(result?.source).toBe(result?.replacement);
	});

	it("preserves CRLF line endings when rewriting a table", () => {
		const source = [
			"| A | B |",
			"| --- | --- |",
			"| 1 | 2 |",
		].join("\r\n");

		const result = moveMarkdownTableColumn(source, 0, 0, 1);

		expect(result).not.toBeNull();
		expect(result?.source).toContain("\r\n");
		expect(result?.source).toBe(
			[
				"| B | A |",
				"| --- | --- |",
				"| 2 | 1 |",
			].join("\r\n"),
		);
	});

	it("remaps columns from a detected DOM order map", () => {
		const source = [
			"| Name | Age | Notes |",
			"| --- | --- | --- |",
			"| Michael | 32 | Lead |",
		].join("\n");

		const result = remapMarkdownTableColumns(source, 0, [1, 0, 2]);

		expect(result?.replacement).toBe(
			[
				"| Age | Name | Notes |",
				"| --- | --- | --- |",
				"| 32 | Michael | Lead |",
			].join("\n"),
		);
		expect(result?.source).toBe(result?.replacement);
	});

	it("builds markdown table column signatures compatible with rendered text", () => {
		const source = [
			"| Name | Note | Count |",
			"| :--- | ---: | :---: |",
			"| Alpha | escaped \\| pipe | 1 |",
			"| Beta | `a|b` | 2 |",
		].join("\n");

		expect(getMarkdownTableColumnSignatures(source, 0)).toEqual([
			"Name␟Alpha␟Beta",
			"Note␟escaped | pipe␟a|b",
			"Count␟1␟2",
		]);
	});
});
