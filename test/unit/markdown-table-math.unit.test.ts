import {describe, expect, it} from "vitest";
import {normalizeMarkdownTableMathSource} from "../../src/markdown/markdown-table-math";

describe("markdown-table-math", () => {
	it("rewrites tex line breaks only inside table math", () => {
		const source = [
			"| 公式 | 备注 |",
			"| --- | --- |",
			"| $$\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}$$ | ok |",
			"",
			"$$\\begin{aligned} x &= y \\\\ y &= z \\end{aligned}$$",
		].join("\n");

		const result = normalizeMarkdownTableMathSource(source);

		expect(result.replacements).toHaveLength(1);
		expect(result.source).toBe(
			[
				"| 公式 | 备注 |",
				"| --- | --- |",
				"| $$\\begin{aligned} a &= b \\cr c &= d \\end{aligned}$$ | ok |",
				"",
				"$$\\begin{aligned} x &= y \\\\ y &= z \\end{aligned}$$",
			].join("\n"),
		);
	});

	it("preserves code spans while rewriting real formulas in table cells", () => {
		const source = [
			"| A | B |",
			"| --- | --- |",
			"| `$$a \\\\ b$$` | $$c \\\\ d$$ |",
		].join("\n");

		const result = normalizeMarkdownTableMathSource(source);

		expect(result.source).toBe(
			[
				"| A | B |",
				"| --- | --- |",
				"| `$$a \\\\ b$$` | $$c \\cr d$$ |",
			].join("\n"),
		);
	});

	it("removes html br fragments from one-line table math source", () => {
		const source = [
			"| A | B |",
			"| --- | --- |",
			"| $$<br>\\begin{aligned}<br>a &= b \\cr<br>c &= d<br>\\end{aligned}<br>$$ | ok |",
		].join("\n");

		const result = normalizeMarkdownTableMathSource(source);

		expect(result.source).toBe(
			[
				"| A | B |",
				"| --- | --- |",
				"| $$\\begin{aligned} a &= b \\cr c &= d \\end{aligned}$$ | ok |",
			].join("\n"),
		);
		expect(result.replacements).toHaveLength(1);
	});

	it("removes encoded html br fragments from one-line table math source", () => {
		const source = [
			"| A | B |",
			"| --- | --- |",
			"| $$&lt;br&gt;\\begin{aligned}&lt;br&gt;a &= b \\\\[6pt]&lt;br&gt;c &= d&lt;br&gt;\\end{aligned}&lt;br&gt;$$ | ok |",
		].join("\n");

		const result = normalizeMarkdownTableMathSource(source);

		expect(result.source).toBe(
			[
				"| A | B |",
				"| --- | --- |",
				"| $$\\begin{aligned} a &= b \\cr[6pt] c &= d \\end{aligned}$$ | ok |",
			].join("\n"),
		);
		expect(result.replacements).toHaveLength(1);
	});

	it("preserves CRLF line endings when rewriting table formulas", () => {
		const source = [
			"| A | B |",
			"| --- | --- |",
			"| $$a \\\\ b$$ | 1 |",
		].join("\r\n");

		const result = normalizeMarkdownTableMathSource(source);

		expect(result.source).toContain("\r\n");
		expect(result.source).toBe(
			[
				"| A | B |",
				"| --- | --- |",
				"| $$a \\cr b$$ | 1 |",
				].join("\r\n"),
			);
		});

	it("compacts multiline block formulas in table cells to one line", () => {
		const source = [
			"| 公式 | 备注 |",
			"| --- | --- |",
			"| $$",
			"\\begin{aligned}",
			"a &= b \\\\",
			"c &= d",
			"\\end{aligned}",
			"$$ | ok |",
		].join("\n");

		const result = normalizeMarkdownTableMathSource(source);

		expect(result.source).toBe(
			[
				"| 公式 | 备注 |",
				"| --- | --- |",
				"| $$\\begin{aligned} a &= b \\cr c &= d \\end{aligned}$$ | ok |",
			].join("\n"),
		);
		expect(result.replacements).toHaveLength(1);
	});

	it("rewrites only the table formulas when the same file also contains body math", () => {
		const source = [
			"$$\\begin{aligned}",
			"x &= y \\\\",
			"y &= z",
			"\\end{aligned}$$",
			"",
			"| A | B |",
			"| --- | --- |",
			"| $$<br>\\begin{aligned}<br>a &= b \\\\<br>c &= d<br>\\end{aligned}<br>$$ | ok |",
			"| $m \\\\ n$ | plain |",
		].join("\n");

		const result = normalizeMarkdownTableMathSource(source);

		expect(result.source).toBe(
			[
				"$$\\begin{aligned}",
				"x &= y \\\\",
				"y &= z",
				"\\end{aligned}$$",
				"",
				"| A | B |",
				"| --- | --- |",
				"| $$\\begin{aligned} a &= b \\cr c &= d \\end{aligned}$$ | ok |",
				"| $m \\cr n$ | plain |",
			].join("\n"),
		);
		expect(result.replacements).toHaveLength(1);
	});
});
