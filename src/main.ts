import {MarkdownView, Plugin, TFile} from "obsidian";
import {createBeautifulTableLivePreviewExtension} from "./modes/live-preview";
import {
	BeautifulReadingModeChild,
	BeautifulReadingModeRebinder,
	registerReadingModeProcessor,
} from "./modes/reading-mode";
import {BeautifulTableSettingTab} from "./plugin/settings";
import {BeautifulTableController} from "./core/table-controller";
import {
	BEAUTIFUL_TABLE_STYLE_VIEW_TYPE,
	BeautifulTableStyleView,
} from "./ui/table-sidebar";

export default class BeautifulTablePlugin extends Plugin {
	private readonly readingModeChildren = new Set<BeautifulReadingModeChild>();
	readonly controller = new BeautifulTableController(this);
	private readonly readingModeRebinder = new BeautifulReadingModeRebinder(
		this,
		this.controller,
	);

	async onload(): Promise<void> {
		await this.controller.loadSettings();
		this.addSettingTab(new BeautifulTableSettingTab(this.app, this, this.controller));
		this.registerView(
			BEAUTIFUL_TABLE_STYLE_VIEW_TYPE,
			(leaf) => new BeautifulTableStyleView(leaf, this.controller),
		);
			registerReadingModeProcessor(this, this.controller, this.readingModeChildren);
			this.readingModeRebinder.start();
			this.registerEditorExtension(
				createBeautifulTableLivePreviewExtension(this.controller),
			);
			this.registerEvent(
				this.app.workspace.on("file-open", (file) => {
					this.controller.noteActiveMarkdownView(
						this.app.workspace.getActiveViewOfType(MarkdownView),
					);
					this.controller.syncSelectedTableForFileChange(
						file instanceof TFile ? file : null,
					);
					this.controller.refreshSidebarView();
					this.readingModeRebinder.refreshNow();
					this.readingModeRebinder.scheduleSettledRefresh();
				}),
			);
			this.registerEvent(
				this.app.workspace.on("active-leaf-change", (leaf) => {
					if (!(leaf?.view instanceof MarkdownView)) {
						this.controller.refreshSidebarView();
						return;
					}

					this.controller.noteActiveMarkdownView(leaf.view);
					this.controller.syncSelectedTableForFileChange(leaf.view.file ?? null);
					this.controller.refreshSidebarView();
					this.readingModeRebinder.refreshNow();
					this.readingModeRebinder.scheduleSettledRefresh();
				}),
			);
			this.registerEvent(
				this.app.workspace.on("layout-change", () => {
					this.controller.noteActiveMarkdownView(
						this.app.workspace.getActiveViewOfType(MarkdownView),
					);
					this.controller.refreshSidebarView();
					this.readingModeRebinder.refreshNow();
					this.readingModeRebinder.scheduleSettledRefresh();
				}),
			);
		this.addCommand({
			id: "open-table-style-sidebar",
			name: this.controller.t("openSidebarCommand"),
			callback: () => void this.controller.openEditableTableStyleSidebar(),
		});
	}

	onunload(): void {
		for (const child of [...this.readingModeChildren]) {
			child.unload();
		}

		this.readingModeChildren.clear();
		this.readingModeRebinder.destroy();
		this.controller.onunload();
	}
}
