export type PluginLanguage = "zh" | "en";

type TranslationKey =
	| "languageSettingName"
	| "languageSettingDesc"
	| "languageOptionZh"
	| "languageOptionEn"
	| "tableMathOptimizationName"
	| "tableMathOptimizationDesc"
	| "debugLoggingName"
	| "debugLoggingDesc"
	| "defaultHeaderRowName"
	| "defaultHeaderRowDesc"
	| "defaultFirstColumnHeaderName"
	| "defaultFirstColumnHeaderDesc"
	| "defaultStripedName"
	| "defaultStripedDesc"
	| "defaultCompactName"
	| "defaultCompactDesc"
	| "defaultRadiusName"
	| "defaultRadiusDesc"
	| "sidebarTitle"
	| "sidebarEmptyDesc"
	| "sidebarMeta"
	| "headerRowName"
	| "headerRowDesc"
	| "firstColumnHeaderName"
	| "firstColumnHeaderDesc"
	| "stripedName"
	| "stripedDesc"
	| "compactName"
	| "compactDesc"
	| "radiusName"
	| "radiusDesc"
	| "columnWidthsTitle"
	| "columnWidthsHint"
	| "columnLabel"
	| "columnPlaceholder"
	| "columnWidthIncreaseTooltip"
	| "columnWidthDecreaseTooltip"
	| "headerColumnBadge"
	| "columnAlignmentName"
	| "columnAlignmentDesc"
	| "alignmentCurrent"
	| "alignmentDefault"
	| "alignmentLeft"
	| "alignmentCenter"
	| "alignmentRight"
	| "alignmentTop"
	| "alignmentMiddle"
	| "alignmentBottom"
	| "horizontalAlignmentTooltip"
	| "verticalAlignmentTooltip"
	| "alignmentSeparatorHorizontal"
	| "alignmentSeparatorVertical"
	| "resetName"
	| "resetDesc"
	| "resetButton"
	| "switchToLivePreviewNotice"
	| "openSidebarCommand";

type TranslationDictionary = Record<TranslationKey, string>;

const translations: Record<PluginLanguage, TranslationDictionary> = {
	zh: {
		languageSettingName: "界面语言",
		languageSettingDesc: "设置插件设置页和表格侧栏的显示语言。",
		languageOptionZh: "中文",
		languageOptionEn: "English",
		tableMathOptimizationName: "公式优化",
		tableMathOptimizationDesc:
			"优化表格内公式的源码换行、渲染修补和列宽测量。默认开启。",
		debugLoggingName: "调试日志",
		debugLoggingDesc:
			"开启后会在开发者控制台输出表格绑定和列交换诊断信息。排查完建议关闭。",
		defaultHeaderRowName: "默认标题行",
		defaultHeaderRowDesc: "控制新表格是否将第一行显示为标题行样式。",
		defaultFirstColumnHeaderName: "默认标题列",
		defaultFirstColumnHeaderDesc: "控制新表格是否将第一列显示为标题列样式。",
		defaultStripedName: "默认斑马纹",
		defaultStripedDesc: "对没有单独配置的表格启用隔行背景色。",
		defaultCompactName: "默认紧凑间距",
		defaultCompactDesc: "为新表格使用更紧凑的单元格内边距。",
		defaultRadiusName: "默认圆角",
		defaultRadiusDesc: "未单独配置的表格默认圆角大小。",
		sidebarTitle: "表格样式",
		sidebarEmptyDesc: "在阅读模式或实时预览中点击任意 Markdown 表格，即可在这里编辑它的样式。",
		sidebarMeta: "{filePath} · 表格 {tableNumber}",
		headerRowName: "第一行作为标题行",
		headerRowDesc: "关闭后，第一行将按普通单元格样式显示。",
		firstColumnHeaderName: "第一列作为标题列",
		firstColumnHeaderDesc: "关闭后，第一列将按普通单元格样式显示。",
		stripedName: "斑马纹行",
		stripedDesc: "为表格行添加隔行背景色。",
		compactName: "紧凑间距",
		compactDesc: "减小单元格内边距，让表格更紧凑。",
		radiusName: "圆角大小",
		radiusDesc: "调整表格外边框圆角。",
		columnWidthsTitle: "列宽",
		columnWidthsHint: "仅支持像素值。首次选择表格时会根据内容填入估算宽度。",
		columnLabel: "第 {columnNumber} 列",
		columnPlaceholder: "px",
		columnWidthIncreaseTooltip: "增加 10px",
		columnWidthDecreaseTooltip: "减少 10px",
		headerColumnBadge: "标题列",
		columnAlignmentName: "对齐方式",
		columnAlignmentDesc: "在同一个下拉框中设置水平或垂直对齐。",
		alignmentCurrent: "当前：{horizontal} / {vertical}",
		alignmentDefault: "默认对齐",
		alignmentLeft: "左对齐",
		alignmentCenter: "居中对齐",
		alignmentRight: "右对齐",
		alignmentTop: "顶部对齐",
		alignmentMiddle: "垂直居中",
		alignmentBottom: "底部对齐",
		horizontalAlignmentTooltip: "水平对齐：{alignment}",
		verticalAlignmentTooltip: "垂直对齐：{alignment}",
		alignmentSeparatorHorizontal: "──────── 水平对齐 ────────",
		alignmentSeparatorVertical: "──────── 垂直对齐 ────────",
		resetName: "重置当前表格",
		resetDesc: "恢复默认样式，并按当前内容重新计算最佳列宽。",
		resetButton: "重置",
		switchToLivePreviewNotice: "切换到实时预览后再编辑表格样式。",
		openSidebarCommand: "打开表格样式侧栏",
	},
	en: {
		languageSettingName: "Interface language",
		languageSettingDesc: "Choose the display language for plugin settings and the table sidebar.",
		languageOptionZh: "中文",
		languageOptionEn: "English",
		tableMathOptimizationName: "Formula optimization",
		tableMathOptimizationDesc:
			"Optimize source line breaks, rendering repair, and width measurement for formulas in tables. Enabled by default.",
		debugLoggingName: "Debug logging",
		debugLoggingDesc:
			"Print table binding and column reorder diagnostics to the developer console. Turn it off after troubleshooting.",
		defaultHeaderRowName: "Default header row",
		defaultHeaderRowDesc: "Choose whether new tables show the first row with header styling.",
		defaultFirstColumnHeaderName: "Default header column",
		defaultFirstColumnHeaderDesc:
			"Choose whether new tables show the first column with header styling.",
		defaultStripedName: "Default striped rows",
		defaultStripedDesc: "Apply zebra rows to tables that do not have custom settings.",
		defaultCompactName: "Default compact spacing",
		defaultCompactDesc: "Use tighter cell padding for new tables.",
		defaultRadiusName: "Default corner radius",
		defaultRadiusDesc: "Base radius for tables without custom settings.",
		sidebarTitle: "Table Style",
		sidebarEmptyDesc: "Click any markdown table in Reading Mode or Live Preview to edit its style here.",
		sidebarMeta: "{filePath} · Table {tableNumber}",
		headerRowName: "Use first row as header",
		headerRowDesc: "When disabled, the first row uses the same style as regular cells.",
		firstColumnHeaderName: "Use first column as header",
		firstColumnHeaderDesc:
			"When disabled, the first column uses the same style as regular cells.",
		stripedName: "Striped rows",
		stripedDesc: "Alternate row background colors.",
		compactName: "Compact spacing",
		compactDesc: "Reduce cell padding for denser tables.",
		radiusName: "Corner radius",
		radiusDesc: "Adjust the table border radius.",
		columnWidthsTitle: "Column Widths",
		columnWidthsHint: "Pixels only. The first selection fills estimated widths from content.",
		columnLabel: "Column {columnNumber}",
		columnPlaceholder: "px",
		columnWidthIncreaseTooltip: "Increase by 10px",
		columnWidthDecreaseTooltip: "Decrease by 10px",
		headerColumnBadge: "Header",
		columnAlignmentName: "Alignment",
		columnAlignmentDesc: "Use one dropdown to adjust horizontal or vertical alignment.",
		alignmentCurrent: "Current: {horizontal} / {vertical}",
		alignmentDefault: "Default alignment",
		alignmentLeft: "Align left",
		alignmentCenter: "Align center",
		alignmentRight: "Align right",
		alignmentTop: "Align top",
		alignmentMiddle: "Vertical center",
		alignmentBottom: "Align bottom",
		horizontalAlignmentTooltip: "Horizontal alignment: {alignment}",
		verticalAlignmentTooltip: "Vertical alignment: {alignment}",
		alignmentSeparatorHorizontal: "──────── Horizontal ────────",
		alignmentSeparatorVertical: "──────── Vertical ────────",
		resetName: "Reset current table",
		resetDesc: "Restore defaults and recalculate optimal column widths from current content.",
		resetButton: "Reset",
		switchToLivePreviewNotice: "Switch to Live Preview to edit table styles.",
		openSidebarCommand: "Open table style sidebar",
	},
};

export function translate(
	language: PluginLanguage,
	key: TranslationKey,
	vars?: Record<string, string | number>,
): string {
	const template = translations[language][key] ?? translations.en[key];

	if (!vars) {
		return template;
	}

	return Object.entries(vars).reduce(
		(result, [name, value]) => result.split(`{${name}}`).join(String(value)),
		template,
	);
}
