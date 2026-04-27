// @vitest-environment jsdom

import {describe, expect, it} from "vitest";
import {
	normalizeMathLineBreaksInTex,
	normalizeTableMathInTable,
	normalizeTableMathLineBreaks,
} from "../../src/rendering/table-math-normalizer";

function createMathTableCell(
	cellMarkup: string,
): HTMLTableCellElement {
	document.body.innerHTML = `
		<table>
			<tbody>
				<tr>
					<td id="target">${cellMarkup}</td>
				</tr>
			</tbody>
		</table>
		<p id="outside">$$\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}$$</p>
	`;

	return document.getElementById("target") as HTMLTableCellElement;
}

describe("table math normalizer", () => {
	describe("math content normalization", () => {
		it.each([
			[
				"T01 aligned",
				"$$\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}$$",
				"$$\\begin{aligned} a &= b \\cr c &= d \\end{aligned}$$",
			],
			[
				"T02 gather",
				"$$\\begin{gather} a=b \\\\ c=d \\end{gather}$$",
				"$$\\begin{gather} a=b \\cr c=d \\end{gather}$$",
			],
			[
				"T03 align",
				"$$\\begin{align} a&=b \\\\ c&=d \\end{align}$$",
				"$$\\begin{align} a&=b \\cr c&=d \\end{align}$$",
			],
			[
				"T04 array",
				"$$\\begin{array}{cc} a & b \\\\ c & d \\end{array}$$",
				"$$\\begin{array}{cc} a & b \\cr c & d \\end{array}$$",
			],
			[
				"T05 cases",
				"$$f(x) = \\begin{cases} 1 & x>0 \\\\ 0 & x\\le0 \\end{cases}$$",
				"$$f(x) = \\begin{cases} 1 & x>0 \\cr 0 & x\\le0 \\end{cases}$$",
			],
			[
				"T06 pmatrix",
				"$$\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}$$",
				"$$\\begin{pmatrix} a & b \\cr c & d \\end{pmatrix}$$",
			],
			[
				"T07 continuous breaks",
				"$$\\begin{aligned} a\\\\b\\\\c \\end{aligned}$$",
				"$$\\begin{aligned} a\\crb\\crc \\end{aligned}$$",
			],
			[
				"T08 spacing suffix",
				"$$a \\\\[6pt] b$$",
				"$$a \\cr[6pt] b$$",
			],
			[
				"T09 inline math in table",
				"$a = b \\\\ c = d$",
				"$a = b \\cr c = d$",
			],
			[
				"T10 block math in table",
				"$$\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}$$",
				"$$\\begin{aligned} a &= b \\cr c &= d \\end{aligned}$$",
			],
			[
				"T11 pre-existing cr",
				"$$\\begin{aligned} a &= b \\cr c &= d \\end{aligned}$$",
				"$$\\begin{aligned} a &= b \\cr c &= d \\end{aligned}$$",
			],
			[
				"T12 mixed text and math",
				"prefix $$a \\\\ b$$ suffix",
				"prefix $$a \\cr b$$ suffix",
			],
			[
				"T13 multiple math segments",
				"$$a \\\\ b$$ and $c \\\\ d$",
				"$$a \\cr b$$ and $c \\cr d$",
			],
			[
				"T14 non-math backslashes",
				"path \\\\ server",
				"path \\\\ server",
			],
			[
				"T16 unclosed math",
				"$$\\begin{aligned} a &= b \\\\ c &= d",
				"$$\\begin{aligned} a &= b \\\\ c &= d",
			],
			[
				"T17 code span",
				"`$$a \\\\ b$$` and $$c \\\\ d$$",
				"`$$a \\\\ b$$` and $$c \\cr d$$",
			],
		])("%s", (_name, input, expected) => {
			expect(normalizeTableMathLineBreaks(input)).toBe(expected);
		});

		it("repairs textual and element html breaks inside raw tex", () => {
			expect(
				normalizeMathLineBreaksInTex("\\begin{aligned} a &= b <br> c &= d \\end{aligned}"),
			).toBe("\\begin{aligned} a &= b \n c &= d \\end{aligned}");
			expect(
				normalizeMathLineBreaksInTex("\\begin{aligned} a &= b &lt;br&gt; c &= d \\end{aligned}"),
			).toBe("\\begin{aligned} a &= b \n c &= d \\end{aligned}");
		});

		it("preserves source newlines while still converting tex line breaks", () => {
			expect(
				normalizeMathLineBreaksInTex(
					"$$<br>\\begin{aligned}<br>a &= b \\\\<br>c &= d<br>\\end{aligned}<br>$$",
				),
			).toBe(
				"$$\n\\begin{aligned}\na &= b \\cr\nc &= d\n\\end{aligned}\n$$",
			);
		});

		it("can compact multiline tex into a single line for source storage", () => {
			expect(
				normalizeMathLineBreaksInTex(
					[
						"\\begin{aligned}",
						"a &= b \\\\",
						"c &= d",
						"\\end{aligned}",
					].join("\n"),
					{compactWhitespace: true},
				),
			).toBe("\\begin{aligned} a &= b \\cr c &= d \\end{aligned}");
		});
	});

	describe("table DOM normalization", () => {
		it("repairs simple table-cell math broken into br elements", () => {
			const cell = createMathTableCell(
				"$$<br>\\begin{aligned}<br>a &= b \\\\<br>c &= d<br>\\end{aligned}<br>$$",
			);
			const table = cell.closest("table");

			expect(table).toBeInstanceOf(HTMLTableElement);
			expect(normalizeTableMathInTable(table as HTMLTableElement)).toBe(true);
			expect(cell.textContent).toBe(
				"$$\n\\begin{aligned}\na &= b \\cr\nc &= d\n\\end{aligned}\n$$",
			);
		});

		it("repairs raw math wrapper content before MathJax typesets", () => {
			const cell = createMathTableCell(
				'<span class="math math-inline">\\begin{aligned}<br>a &= b \\\\<br>c &= d<br>\\end{aligned}</span>',
			);
			const table = cell.closest("table");
			const math = cell.querySelector(".math");

			expect(table).toBeInstanceOf(HTMLTableElement);
			expect(math).toBeInstanceOf(HTMLElement);
			expect(normalizeTableMathInTable(table as HTMLTableElement)).toBe(true);
			expect(math?.textContent).toBe(
				"\\begin{aligned}\na &= b \\cr\nc &= d\n\\end{aligned}",
			);
		});

		it("does not touch formulas outside the target table", () => {
			const cell = createMathTableCell("$$a \\\\ b$$");
			const table = cell.closest("table");
			const outside = document.getElementById("outside");

			expect(table).toBeInstanceOf(HTMLTableElement);
			expect(outside?.textContent).toBe(
				"$$\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}$$",
			);

			normalizeTableMathInTable(table as HTMLTableElement);

			expect(outside?.textContent).toBe(
				"$$\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}$$",
			);
		});
	});
});
