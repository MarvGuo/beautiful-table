import {App, PluginSettingTab, Setting} from "obsidian";
import type {Plugin} from "obsidian";
import type {TableIdentityRecord} from "../identity/table-identity-types";
import {PluginLanguage} from "../shared/i18n";
import {DEFAULT_TABLE_STYLE, TableStyleData} from "../styles/table-style";
import type {BeautifulTableController} from "../core/table-controller";

export interface MyPluginSettings {
	language: PluginLanguage;
	enableTableMathOptimization: boolean;
	enableDebugLogging: boolean;
	defaultStyle: TableStyleData;
	tableStyles: Record<string, TableStyleData>;
	tableStylesById: Record<string, TableStyleData>;
	tableIdentityRecords: TableIdentityRecord[];
}

export const DEFAULT_SETTINGS: MyPluginSettings = {
	language: "zh",
	enableTableMathOptimization: true,
	enableDebugLogging: false,
	defaultStyle: DEFAULT_TABLE_STYLE,
	tableStyles: {},
	tableStylesById: {},
	tableIdentityRecords: [],
};

export class BeautifulTableSettingTab extends PluginSettingTab {
	private readonly controller: BeautifulTableController;

	constructor(
		app: App,
		plugin: Plugin,
		controller: BeautifulTableController,
	) {
		super(app, plugin);
		this.controller = controller;
	}

	display(): void {
		const {containerEl} = this;
		const t = this.controller.t.bind(this.controller);

		containerEl.empty();

		new Setting(containerEl)
			.setName(t("languageSettingName"))
			.setDesc(t("languageSettingDesc"))
			.addDropdown((dropdown) =>
					dropdown
						.addOption("zh", t("languageOptionZh"))
						.addOption("en", t("languageOptionEn"))
						.setValue(this.controller.settings.language)
						.onChange(async (value) => {
							this.controller.settings.language = value as PluginLanguage;
							await this.controller.saveSettings();
							this.display();
							this.controller.refreshSidebarView();
						}),
				);

		new Setting(containerEl)
			.setName(t("tableMathOptimizationName"))
			.setDesc(t("tableMathOptimizationDesc"))
			.addToggle((toggle) =>
				toggle
					.setValue(this.controller.settings.enableTableMathOptimization)
					.onChange(async (value) => {
						this.controller.settings.enableTableMathOptimization = value;
						await this.controller.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName(t("debugLoggingName"))
			.setDesc(t("debugLoggingDesc"))
			.addToggle((toggle) =>
				toggle
					.setValue(this.controller.settings.enableDebugLogging)
					.onChange(async (value) => {
						this.controller.settings.enableDebugLogging = value;
						await this.controller.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName(t("defaultHeaderRowName"))
			.setDesc(t("defaultHeaderRowDesc"))
			.addToggle((toggle) =>
				toggle.setValue(this.controller.settings.defaultStyle.headerRow).onChange(async (value) => {
					this.controller.settings.defaultStyle.headerRow = value;
					await this.controller.saveSettings();
					this.controller.refreshAllTables();
				}),
			);

		new Setting(containerEl)
			.setName(t("defaultFirstColumnHeaderName"))
				.setDesc(t("defaultFirstColumnHeaderDesc"))
				.addToggle((toggle) =>
					toggle
						.setValue(this.controller.settings.defaultStyle.firstColumnHeader)
						.onChange(async (value) => {
							this.controller.settings.defaultStyle.firstColumnHeader = value;
							await this.controller.saveSettings();
							this.controller.refreshAllTables();
						}),
				);

		new Setting(containerEl)
			.setName(t("defaultStripedName"))
			.setDesc(t("defaultStripedDesc"))
			.addToggle((toggle) =>
				toggle.setValue(this.controller.settings.defaultStyle.striped).onChange(async (value) => {
					this.controller.settings.defaultStyle.striped = value;
					await this.controller.saveSettings();
					this.controller.refreshAllTables();
				}),
			);

		new Setting(containerEl)
			.setName(t("defaultCompactName"))
			.setDesc(t("defaultCompactDesc"))
			.addToggle((toggle) =>
				toggle.setValue(this.controller.settings.defaultStyle.compact).onChange(async (value) => {
					this.controller.settings.defaultStyle.compact = value;
					await this.controller.saveSettings();
					this.controller.refreshAllTables();
				}),
			);

		new Setting(containerEl)
			.setName(t("defaultRadiusName"))
			.setDesc(t("defaultRadiusDesc"))
			.addSlider((slider) =>
					slider
						.setLimits(0, 16, 1)
						.setDynamicTooltip()
						.setValue(this.controller.settings.defaultStyle.borderRadius)
						.onChange(async (value) => {
							this.controller.settings.defaultStyle.borderRadius = value;
							await this.controller.saveSettings();
							this.controller.refreshAllTables();
						}),
				);
	}
}
