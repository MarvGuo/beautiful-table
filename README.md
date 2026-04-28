# Beautiful Table

Beautiful Table is an Obsidian plugin for making Markdown tables easier to style, resize, and read. It adds a right sidebar where you can adjust table appearance without changing the Markdown table format itself.

## Demo

![Beautiful Table demo](assets/beautiful-table-demo.gif)

## Highlights

- Edit table styles from a dedicated right sidebar in Live Preview
- Display styled tables in Reading Mode without editing controls
- Set column widths with pixel values only
- Auto-calculate best-fit widths from table content
- Quickly increase or decrease column width with arrow keys; touch devices also show step buttons
- Reorder columns by long-press dragging column controls in the sidebar
- Configure horizontal and vertical alignment per column
- Use the first row as a styled header row, or treat it as normal content
- Enable compact spacing by default for denser tables
- Toggle zebra striping and rounded corners
- Persist settings per table
- Supports Chinese and English interface text
- Runs locally in Obsidian with no network requests

## How It Works

Beautiful Table keeps your source as normal Markdown tables. It does not convert tables into HTML, databases, or a custom syntax.

When you select a table, the plugin stores visual settings for that table and applies them in Obsidian. Column widths are written as pixel-based style settings in plugin data, not into your note content.

Most style changes are stored in plugin data only. Column reordering is the exception: when you drag a column to a new position, Beautiful Table rewrites the selected Markdown table so the source order matches the visual order.

## Basic Usage

1. Open a note containing a Markdown table.
2. Switch to Live Preview.
3. Click any table.
4. The **Table Style** sidebar opens on the right.
5. Adjust column widths, alignment, header row behavior, zebra striping, compact spacing, and corner radius.

You can also open the sidebar from the command palette with **Open table style sidebar**.

Reading Mode is display-only. Styled tables still render there, but clicking a table will not select it for editing. If a table was selected in Live Preview and you then switch to Reading Mode, the sidebar switches to a read-only state and stale controls are blocked from changing the previous Live Preview table.

## Column Widths

Beautiful Table uses pixel widths only. Percentages and relative widths are intentionally not supported, so tables can be narrower or wider than the editor viewport.

When a styled table is wider than the editor or reading pane, Beautiful Table keeps the table at its calculated width and adds horizontal scrolling around that table.

Short tables do not expose horizontal scrolling. The scroll container stays inert unless the calculated table width or the rendered scroll area is actually wider than the current editor or reading pane, so compact tables should feel the same as normal Obsidian tables.

The available width is measured from the narrowest effective visible ancestor around the table. In Live Preview this handles both normal and readable-line-length layouts; in Reading Mode it uses the preview pane constraints. This keeps very wide tables scrollable without letting wider outer DOM wrappers hide small overflows.

### Initial Widths

The first time a table is selected, Beautiful Table calculates initial column widths from the current table content. After that, widths stay stable.

Adding or removing columns does not automatically recalculate all existing widths, so carefully adjusted tables will not unexpectedly shift.

Column width inputs are committed when the field loses focus or when you press Enter. This keeps temporary edits, such as deleting `100` before typing `80`, from shrinking the table through intermediate values. Using the number input's arrow keys still applies each step immediately for live feedback. On touch devices, Beautiful Table also shows step buttons for the same quick adjustments. Press Escape to discard the current edit and restore the last committed value.

### Reset Widths

Use **Reset current table** to recalculate widths from the current table content. The recalculated values are written back into the column width inputs so you can continue adjusting them manually.

The reset algorithm uses a mixed strategy:

- Measures Chinese/full-width characters as wider than ASCII characters
- Finds unbreakable atoms such as words, numbers, code fragments, paths, and URLs
- Gives every column a minimum usable width
- Distributes remaining space by content volume, uniqueness, and column importance
- Prevents a single column from taking too much width
- Smooths extreme neighboring column differences for a more balanced look

## Column Reordering

Columns can be reordered directly from the sidebar:

1. Long-press a column row in the sidebar.
2. Drag it to the target position.
3. Release to move that Markdown table column.

The sidebar shows a live reorder animation while dragging. Inputs and icon buttons inside the column row still behave normally and do not start dragging.

When a column is moved:

- The Markdown table source is updated.
- Column widths move with the column.
- Horizontal and vertical alignment move with the column.
- Header labels in the sidebar stay based on column index internally, so duplicate header names are safe.
- Escaped pipes and code-span pipes are handled when parsing table rows.

## Table Style Options

### Header Row

When enabled, the first row is displayed with header styling. When disabled, the first row uses normal cell styling.

If a table has repeated or long header labels, the sidebar still uses the internal column index for storage. Header text is only used as a display label.

### Zebra Striping

Zebra striping applies alternating row backgrounds. When header row mode is disabled, striping starts in a way that feels natural for a table without a separate header.

### Compact Spacing

Compact spacing uses tighter cell padding. It is enabled by default for new tables, but can be toggled per table.

### Alignment

Each column can be aligned horizontally and vertically:

- Horizontal: left, center, right
- Vertical: top, middle, bottom

The default alignment is left and top.

### Rounded Corners

Corner radius can be adjusted from the sidebar. The default is configured in plugin settings.

## Settings

Open **Settings → Beautiful Table** to configure defaults for new tables:

- Interface language
- Formula optimization for formulas inside tables
- Default header row behavior
- Default zebra striping
- Default compact spacing
- Default corner radius

Per-table changes override these defaults.

Formula optimization is enabled by default. It normalizes table-cell formula line breaks, repairs broken rendered formula markup, and helps automatic column width measurement use the rendered formula size instead of raw TeX source length.

## Internationalization

The plugin currently includes:

- Chinese (`zh`)
- English (`en`)

Interface language affects the settings page and table sidebar.

## Privacy

Beautiful Table works locally inside Obsidian.

- No network requests
- No telemetry
- No remote services
- No vault content is sent anywhere

Table style settings are saved through Obsidian plugin data.

## Installation for Development

1. Clone this repository.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Build the plugin:

   ```bash
   npm run build
   ```

4. Copy the release files to your vault plugin folder:

   ```text
   <Vault>/.obsidian/plugins/beautiful-table/
   ```

   Required files:

   - `main.js`
   - `manifest.json`
   - `styles.css`

5. Reload Obsidian and enable **Beautiful Table** in **Settings → Community plugins**.

## Development Commands

```bash
npm run dev
```

Starts esbuild in watch mode.

```bash
npm run build
```

Runs TypeScript checks and creates a production bundle.

```bash
npm test
```

Runs the Vitest unit and integration suite.

```bash
npm run test:e2e
```

Runs the lightweight Playwright browser layout checks.

```bash
npm run test:all
```

Runs Vitest followed by the Playwright E2E checks.

For real Obsidian behavior that cannot be fully covered by JSDOM or browser
fixtures, use `docs/manual-regression-checklist.md` before release.

```bash
npm run lint
```

Runs ESLint.

## Project Structure

```text
src/
  main.ts             Plugin entry point
  core/               Table controller, binding store, selection state, style store
  identity/           Stable table identity resolution and migration
  markdown/           Markdown table parsing and formula normalization
  modes/              Reading Mode and Live Preview binding
  plugin/             Settings, defaults, settings tab
  rendering/          Rendered table interactions and math repair
  shared/             Shared helpers such as i18n
  styles/             DOM style application and column width algorithm
  ui/                 Table sidebar UI
test/
  unit/               Pure and DOM-light regression tests
  integration/        Mode/controller lifecycle regression tests
docs/
  column-widths.md               Column width measurement lifecycle and test index
  css-maintenance.md              CSS layering, dangerous rules, manual regression checklist
  table-math-normalization.md     Table formula normalization behavior
  testing-and-identity-flows.md   Test coverage and identity flow notes
styles.css            Table and sidebar styles
manifest.json         Obsidian plugin manifest
```

## Compatibility Notes

- Built for Obsidian `0.15.0` and newer.
- The plugin is not marked desktop-only.
- Live Preview support depends on Obsidian's rendered Markdown table DOM.
- Source Mode is not styled as a rendered table because it displays raw Markdown text.

## Release Checklist

1. Update `version` in `manifest.json`.
2. Update `versions.json` with the same version and minimum Obsidian version.
3. Run `npm run build`.
4. Create a GitHub release using the exact version number as the tag.
5. Upload these release assets:
   - `manifest.json`
   - `main.js`
   - `styles.css`

## License

This project uses the license declared in `package.json`.
