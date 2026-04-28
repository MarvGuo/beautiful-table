import {
	ButtonComponent,
	ExtraButtonComponent,
	ItemView,
	Setting,
	WorkspaceLeaf,
	setIcon,
} from "obsidian";
import type {BeautifulTableController} from "../core/table-controller";
import {
	buildDefaultColumnAlignment,
	TableStyleData,
	TableColumnAlignment,
	TableHorizontalAlignment,
	TableSelection,
	TableVerticalAlignment,
} from "../styles/table-style";

export const BEAUTIFUL_TABLE_STYLE_VIEW_TYPE = "beautiful-table-sidebar";

const COLUMN_DRAG_LONG_PRESS_MS = 360;
const COLUMN_DRAG_CANCEL_DISTANCE = 6;

interface ColumnDragState {
	fromIndex: number;
	sourceEl: HTMLElement;
}

interface SidebarScrollSnapshot {
	scrollTop: number;
	selectionToken: number | null;
	anchorColumnIndex: number | null;
	anchorOffsetTop: number;
}

type TableStyleToggleKey =
	| "headerRow"
	| "firstColumnHeader"
	| "striped"
	| "compact";

interface TableStyleToggleConfig {
	key: TableStyleToggleKey;
	nameKey: Parameters<BeautifulTableController["t"]>[0];
	descKey: Parameters<BeautifulTableController["t"]>[0];
}

const TABLE_STYLE_TOGGLE_SETTINGS: TableStyleToggleConfig[] = [
	{
		key: "headerRow",
		nameKey: "headerRowName",
		descKey: "headerRowDesc",
	},
	{
		key: "firstColumnHeader",
		nameKey: "firstColumnHeaderName",
		descKey: "firstColumnHeaderDesc",
	},
	{
		key: "striped",
		nameKey: "stripedName",
		descKey: "stripedDesc",
	},
	{
		key: "compact",
		nameKey: "compactName",
		descKey: "compactDesc",
	},
];

export class BeautifulTableStyleView extends ItemView {
	private lastRenderedSelectionToken: number | null = null;
	private columnDragState: ColumnDragState | null = null;
	private columnDragCleanup: (() => void) | null = null;

	constructor(
		leaf: WorkspaceLeaf,
		private readonly plugin: BeautifulTableController,
	) {
		super(leaf);
	}

	getViewType(): string {
		return BEAUTIFUL_TABLE_STYLE_VIEW_TYPE;
	}

	getDisplayText(): string {
		return this.plugin.t("sidebarTitle");
	}

	getIcon(): string {
		return "table-properties";
	}

	async onOpen(): Promise<void> {
		this.render();
	}

	async onClose(): Promise<void> {
		this.clearColumnDragState();
		this.contentEl.empty();
	}

	hasFocusedInteractiveControl(): boolean {
		const activeElement = document.activeElement;
		return activeElement instanceof HTMLElement &&
			this.contentEl.contains(activeElement) &&
			activeElement.closest("input, textarea, select, button") !== null;
	}

	render(): void {
		const {contentEl} = this;
		const selection = this.plugin.getSelectedTable();
		const scrollSnapshot = this.captureScrollSnapshot();
		const nextSelectionToken = this.plugin.getSelectedTableSidebarToken();
		const shouldRestoreScroll =
			this.lastRenderedSelectionToken !== null &&
			this.lastRenderedSelectionToken === nextSelectionToken;

		this.clearColumnDragState();
		contentEl.empty();
		contentEl.addClass("beautiful-table-sidebar");
		this.lastRenderedSelectionToken = nextSelectionToken;

		if (!selection) {
			this.renderEmptyState();
			if (shouldRestoreScroll) {
				contentEl.scrollTop = scrollSnapshot.scrollTop;
			}
			return;
		}

		this.renderHeader(selection);
		if (!this.plugin.isSelectedTableEditable()) {
			this.renderReadOnlyState();
			if (shouldRestoreScroll) {
				contentEl.scrollTop = scrollSnapshot.scrollTop;
			}
			return;
		}

		this.renderStyleControls(selection);
		this.renderColumnControls(selection);
		this.renderResetAction(selection);

		if (shouldRestoreScroll) {
			this.restoreScrollSnapshot(scrollSnapshot);
		}
	}

	private captureScrollSnapshot(): SidebarScrollSnapshot {
		const {contentEl} = this;
		const selectionToken = this.plugin.getSelectedTableSidebarToken();
		const columnSettings = Array.from(
			contentEl.querySelectorAll<HTMLElement>(".beautiful-table-sidebar-column-setting"),
		);
		const containerTop = contentEl.getBoundingClientRect().top;
		const anchorEl =
			columnSettings.find((settingEl) => {
				const rect = settingEl.getBoundingClientRect();
				return rect.bottom > containerTop + 1;
			}) ?? columnSettings.at(-1) ?? null;

		return {
			scrollTop: contentEl.scrollTop,
			selectionToken,
			anchorColumnIndex: anchorEl
				? Number.parseInt(anchorEl.dataset.columnIndex ?? "-1", 10)
				: null,
			anchorOffsetTop: anchorEl ? anchorEl.offsetTop - contentEl.scrollTop : 0,
		};
	}

	private restoreScrollSnapshot(snapshot: SidebarScrollSnapshot): void {
		const {contentEl} = this;
		if (snapshot.anchorColumnIndex !== null && snapshot.anchorColumnIndex >= 0) {
			const anchorEl = contentEl.querySelector<HTMLElement>(
				`.beautiful-table-sidebar-column-setting[data-column-index="${snapshot.anchorColumnIndex}"]`,
			);
			if (anchorEl) {
				contentEl.scrollTop = Math.max(
					0,
					anchorEl.offsetTop - snapshot.anchorOffsetTop,
				);
				return;
			}
		}

		contentEl.scrollTop = snapshot.scrollTop;
	}

	private renderEmptyState(): void {
		const emptyStateEl = this.contentEl.createDiv({
			cls: "beautiful-table-sidebar-empty",
		});
		emptyStateEl.createEl("h3", {text: this.plugin.t("sidebarTitle")});
		emptyStateEl.createEl("p", {
			text: this.plugin.t("sidebarEmptyDesc"),
		});
	}

	private renderHeader(selection: TableSelection): void {
		const headerEl = this.contentEl.createDiv({cls: "beautiful-table-sidebar-header"});
		headerEl.createEl("h3", {text: this.plugin.t("sidebarTitle")});
		headerEl.createEl("p", {
			cls: "beautiful-table-sidebar-meta",
			text: this.plugin.t("sidebarMeta", {
				filePath: selection.filePath,
				tableNumber: selection.tableIndex + 1,
			}),
		});
	}

	private renderReadOnlyState(): void {
		const readOnlyEl = this.contentEl.createDiv({
			cls: "beautiful-table-sidebar-readonly",
		});
		readOnlyEl.createEl("p", {
			text: this.plugin.t("switchToLivePreviewNotice"),
		});
	}

	private renderStyleControls(selection: TableSelection): void {
		const style = this.plugin.getResolvedStyle(selection.stableId);

		for (const toggleSetting of TABLE_STYLE_TOGGLE_SETTINGS) {
			this.renderTableStyleToggle(selection, style, toggleSetting);
		}

		new Setting(this.contentEl)
			.setName(this.plugin.t("radiusName"))
			.setDesc(this.plugin.t("radiusDesc"))
			.addSlider((slider) =>
				slider
					.setLimits(0, 16, 1)
					.setDynamicTooltip()
					.setValue(style.borderRadius)
					.onChange(async (value) => {
						await this.plugin.updateTableStyle(selection.stableId, {borderRadius: value});
					}),
			);
	}

	private renderTableStyleToggle(
		selection: TableSelection,
		style: TableStyleData,
		config: TableStyleToggleConfig,
	): void {
		new Setting(this.contentEl)
			.setClass("beautiful-table-sidebar-table-style-toggle")
			.setName(this.plugin.t(config.nameKey))
			.setDesc(this.plugin.t(config.descKey))
			.addToggle((toggle) =>
				toggle.setValue(style[config.key]).onChange(async (value) => {
					await this.plugin.updateTableStyle(selection.stableId, {
						[config.key]: value,
					});
					this.render();
				}),
			);
	}

	private renderColumnControls(selection: TableSelection): void {
		const sectionEl = this.contentEl.createDiv({cls: "beautiful-table-sidebar-section"});
		sectionEl.createEl("h4", {text: this.plugin.t("columnWidthsTitle")});
		sectionEl.createEl("p", {
			cls: "beautiful-table-sidebar-hint",
			text: this.plugin.t("columnWidthsHint"),
		});

		const style = this.plugin.getResolvedStyle(selection.stableId);
		const activeColumnIndex = this.plugin.getSelectedTableColumnIndex();

		for (let columnIndex = 0; columnIndex < selection.columnCount; columnIndex += 1) {
			const isHeaderColumn = style.firstColumnHeader && columnIndex === 0;
			const rawAlignment =
				style.columnAlignments[columnIndex] ?? buildDefaultColumnAlignment();
				const columnAlignment = this.getResolvedColumnAlignment(rawAlignment);
				const setting = new Setting(sectionEl)
					.setClass("beautiful-table-sidebar-column-setting")
					.setName(this.plugin.getColumnDisplayLabel(selection, columnIndex))
					.addText((text) => {
					const initialWidth = this.plugin.getColumnWidthInputValue(
						selection.stableId,
						columnIndex,
					);
					let lastCommittedWidth = initialWidth;
					const commitWidth = async (): Promise<void> => {
						const nextWidth = text.inputEl.value;
						if (nextWidth === lastCommittedWidth) {
							return;
						}

						lastCommittedWidth = nextWidth;
						await this.plugin.updateColumnWidth(
							selection.stableId,
							columnIndex,
							nextWidth,
						);
					};

					text.inputEl.type = "number";
					text.inputEl.min = "1";
					text.inputEl.step = "10";
					text.inputEl.inputMode = "numeric";
					text.inputEl.addEventListener("blur", () => {
						void commitWidth();
					});
					text.inputEl.addEventListener("keydown", (event) => {
						if (event.key === "Enter") {
							event.preventDefault();
							void commitWidth();
							text.inputEl.blur();
						}
						if (event.key === "Escape") {
							event.preventDefault();
							text.inputEl.value = lastCommittedWidth;
							text.inputEl.blur();
						}
					});
					text.inputEl.addEventListener("keyup", (event) => {
						if (event.key === "ArrowUp" || event.key === "ArrowDown") {
							void commitWidth();
						}
					});
					text
						.setPlaceholder(this.plugin.t("columnPlaceholder"))
						.setValue(initialWidth);
				})
				.addExtraButton((button) =>
					this.configureColumnWidthButton(
						button,
						"chevron-down",
						this.plugin.t("columnWidthDecreaseTooltip"),
						async () => {
							await this.plugin.adjustColumnWidth(
								selection.stableId,
								columnIndex,
								"decrease",
							);
							this.render();
						},
					),
				)
				.addExtraButton((button) =>
					this.configureColumnWidthButton(
						button,
						"chevron-up",
						this.plugin.t("columnWidthIncreaseTooltip"),
						async () => {
							await this.plugin.adjustColumnWidth(
								selection.stableId,
								columnIndex,
								"increase",
							);
							this.render();
						},
					),
				)
				.addExtraButton((button) =>
					this.configureAlignmentButton(
						button,
						this.getHorizontalAlignmentIcon(columnAlignment.horizontal),
						this.plugin.t("horizontalAlignmentTooltip", {
							alignment: this.getHorizontalAlignmentLabel(columnAlignment),
						}),
						async () => {
							await this.plugin.updateColumnAlignment(
								selection.stableId,
								columnIndex,
								this.getNextHorizontalAlignment(columnAlignment.horizontal),
							);
							this.render();
						},
					),
				)
				.addExtraButton((button) =>
					this.configureAlignmentButton(
						button,
						this.getVerticalAlignmentIcon(columnAlignment.vertical),
						this.plugin.t("verticalAlignmentTooltip", {
							alignment: this.getVerticalAlignmentLabel(columnAlignment),
						}),
						async () => {
							await this.plugin.updateColumnAlignment(
								selection.stableId,
								columnIndex,
								this.getNextVerticalAlignment(columnAlignment.vertical),
							);
							this.render();
						},
					),
				);

				setting.settingEl.toggleClass(
					"is-column-active",
					activeColumnIndex === columnIndex,
				);
				setting.settingEl.toggleClass("is-header-column", isHeaderColumn);
				setting.controlEl.addClass("beautiful-table-sidebar-column-control");
				if (isHeaderColumn) {
					const nameEl = setting.settingEl.querySelector<HTMLElement>(".setting-item-name");
					const badgeEl = nameEl?.createSpan({
						cls: "beautiful-table-sidebar-column-badge",
					});
					if (badgeEl) {
						setIcon(badgeEl, "bookmark");
						badgeEl.setAttribute("aria-label", this.plugin.t("headerColumnBadge"));
						badgeEl.setAttribute("title", this.plugin.t("headerColumnBadge"));
					}
				}
				this.configureColumnDrag(setting, selection, columnIndex);
		}
	}

	private configureColumnDrag(
		setting: Setting,
		selection: TableSelection,
		columnIndex: number,
	): void {
		setting.settingEl.addClass("beautiful-table-sidebar-column-draggable");
		setting.settingEl.dataset.columnIndex = columnIndex.toString();
		setting.settingEl.addEventListener("pointerdown", (event) => {
			this.handleColumnDragPointerDown(event, setting, selection, columnIndex);
		});
		setting.settingEl.addEventListener("contextmenu", (event) => {
			if (this.columnDragState) {
				event.preventDefault();
			}
		});
	}

	private handleColumnDragPointerDown(
		event: PointerEvent,
		setting: Setting,
		selection: TableSelection,
		columnIndex: number,
	): void {
		if (
			selection.columnCount < 2 ||
			(event.pointerType === "mouse" && event.button !== 0) ||
			this.shouldIgnoreColumnDragTarget(event.target, setting.controlEl)
		) {
			return;
		}

		this.clearColumnDragState();

		const startX = event.clientX;
		const startY = event.clientY;
		let isDragging = false;
		let longPressTimer: number | null = window.setTimeout(() => {
			isDragging = true;
			this.columnDragState = {
				fromIndex: columnIndex,
				sourceEl: setting.settingEl,
			};
			setting.settingEl.addClass("is-column-dragging");
			this.contentEl.addClass("is-column-dragging");
			this.updateColumnDragPreview(event.clientX, event.clientY);
		}, COLUMN_DRAG_LONG_PRESS_MS);

		const cleanup = (): void => {
			if (longPressTimer !== null) {
				window.clearTimeout(longPressTimer);
				longPressTimer = null;
			}

			window.removeEventListener("pointermove", handlePointerMove, true);
			window.removeEventListener("pointerup", handlePointerUp, true);
			window.removeEventListener("pointercancel", cleanup, true);
			setting.settingEl.removeClass("is-column-dragging");
			this.contentEl.removeClass("is-column-dragging");
			this.clearColumnDragPreview();
			this.columnDragState = null;

			if (this.columnDragCleanup === cleanup) {
				this.columnDragCleanup = null;
			}
		};

		const handlePointerMove = (moveEvent: PointerEvent): void => {
			if (!isDragging) {
				const movedDistance = Math.hypot(
					moveEvent.clientX - startX,
					moveEvent.clientY - startY,
				);
				if (movedDistance > COLUMN_DRAG_CANCEL_DISTANCE) {
					cleanup();
				}
				return;
			}

			moveEvent.preventDefault();
			this.updateColumnDragPreview(moveEvent.clientX, moveEvent.clientY);
		};

		const handlePointerUp = (upEvent: PointerEvent): void => {
			const targetIndex = this.getCurrentColumnDragIndex();
			const shouldSwap =
				isDragging && targetIndex !== null && targetIndex !== columnIndex;

			if (isDragging) {
				upEvent.preventDefault();
			}

			cleanup();

			if (shouldSwap) {
				void this.plugin
					.moveSelectedTableColumn(selection, columnIndex, targetIndex)
					.then((didMove) => {
						if (!didMove) {
							this.render();
						}
					});
			}
		};

		this.columnDragCleanup = cleanup;
		window.addEventListener("pointermove", handlePointerMove, true);
		window.addEventListener("pointerup", handlePointerUp, true);
		window.addEventListener("pointercancel", cleanup, true);
	}

	private shouldIgnoreColumnDragTarget(
		target: EventTarget | null,
		controlEl: HTMLElement,
	): boolean {
		if (!(target instanceof HTMLElement)) {
			return true;
		}

		return (
			controlEl.contains(target) ||
			target.closest("button, input, select, textarea, a, .clickable-icon") !== null
		);
	}

	private updateColumnDragPreview(clientX: number, clientY: number): void {
		const state = this.columnDragState;
		if (!state) {
			return;
		}

		const targetEl = this.getColumnSettingElementFromPoint(clientX, clientY);
		const targetParentEl = targetEl?.parentElement ?? null;
		this.clearColumnDragTarget();

		if (
			targetEl &&
			targetParentEl &&
			targetEl !== state.sourceEl &&
			targetParentEl === state.sourceEl.parentElement
		) {
			const previousRects = this.captureColumnSettingRects();
			const targetRect = targetEl.getBoundingClientRect();
			const shouldInsertAfter = clientY > targetRect.top + targetRect.height / 2;
			targetParentEl.insertBefore(
				state.sourceEl,
				shouldInsertAfter ? targetEl.nextSibling : targetEl,
			);
			this.animateColumnSettingReorder(previousRects);
			targetEl.addClass("is-column-drop-target");
			return;
		}
	}

	private getCurrentColumnDragIndex(): number | null {
		const state = this.columnDragState;
		if (!state) {
			return null;
		}

		const currentIndex = this.getColumnSettingElements().indexOf(state.sourceEl);
		return currentIndex >= 0 ? currentIndex : null;
	}

	private getColumnSettingElementFromPoint(
		clientX: number,
		clientY: number,
	): HTMLElement | null {
		const element = document.elementFromPoint(clientX, clientY);
		const settingEl = element?.closest(
			".beautiful-table-sidebar-column-setting",
		);

		if (!(settingEl instanceof HTMLElement)) {
			return null;
		}

		return this.contentEl.contains(settingEl) ? settingEl : null;
	}

	private getColumnSettingElements(): HTMLElement[] {
		return Array.from(
			this.contentEl.querySelectorAll<HTMLElement>(
				".beautiful-table-sidebar-column-setting",
			),
		);
	}

	private captureColumnSettingRects(): Map<HTMLElement, DOMRect> {
		const rects = new Map<HTMLElement, DOMRect>();
		for (const settingEl of this.getColumnSettingElements()) {
			rects.set(settingEl, settingEl.getBoundingClientRect());
		}

		return rects;
	}

	private animateColumnSettingReorder(
		previousRects: Map<HTMLElement, DOMRect>,
	): void {
		for (const settingEl of this.getColumnSettingElements()) {
			const previousRect = previousRects.get(settingEl);
			if (!previousRect) {
				continue;
			}

			const nextRect = settingEl.getBoundingClientRect();
			const deltaY = previousRect.top - nextRect.top;
			if (Math.abs(deltaY) < 1) {
				continue;
			}

			settingEl.style.transition = "none";
			settingEl.style.transform = `translateY(${deltaY}px)`;
			window.requestAnimationFrame(() => {
				settingEl.style.transition = "transform 150ms ease";
				settingEl.style.transform = "";
			});
		}
	}

	private clearColumnDragTarget(): void {
		this.contentEl
			.querySelectorAll(".beautiful-table-sidebar-column-setting.is-column-drop-target")
			.forEach((element) => element.removeClass("is-column-drop-target"));
	}

	private clearColumnDragPreview(): void {
		this.clearColumnDragTarget();
		for (const settingEl of this.getColumnSettingElements()) {
			settingEl.style.removeProperty("transition");
			settingEl.style.removeProperty("transform");
		}
	}

	private clearColumnDragState(): void {
		const cleanup = this.columnDragCleanup;
		this.columnDragCleanup = null;
		cleanup?.();
		this.columnDragState?.sourceEl.removeClass("is-column-dragging");
		this.columnDragState = null;
		this.contentEl.removeClass("is-column-dragging");
		this.clearColumnDragPreview();
	}

	private renderResetAction(selection: TableSelection): void {
		new Setting(this.contentEl)
			.setName(this.plugin.t("resetName"))
			.setDesc(this.plugin.t("resetDesc"))
			.addButton((button: ButtonComponent) => {
				button.setButtonText(this.plugin.t("resetButton")).setCta().onClick(async () => {
					await this.plugin.resetTableStyle(selection.stableId);
					this.render();
				});
		});
	}

	private configureColumnWidthButton(
		button: ExtraButtonComponent,
		icon: string,
		tooltip: string,
		onClick: () => Promise<void>,
	): void {
		button
			.setIcon(icon)
			.setTooltip(tooltip)
			.onClick(() => void onClick());
		button.extraSettingsEl.addClass("beautiful-table-sidebar-icon-button");
		button.extraSettingsEl.addClass("beautiful-table-sidebar-width-button");
	}

	private configureAlignmentButton(
		button: ExtraButtonComponent,
		icon: string,
		tooltip: string,
		onClick: () => Promise<void>,
	): void {
		button
			.setIcon(icon)
			.setTooltip(tooltip)
			.onClick(() => void onClick());
		button.extraSettingsEl.addClass("beautiful-table-sidebar-icon-button");
	}

	private getResolvedColumnAlignment(
		alignment?: Partial<TableColumnAlignment>,
	): TableColumnAlignment {
		const fallback = buildDefaultColumnAlignment();

		return {
			horizontal: alignment?.horizontal ?? fallback.horizontal,
			vertical: alignment?.vertical ?? fallback.vertical,
		};
	}

	private getNextHorizontalAlignment(
		currentAlignment: TableColumnAlignment["horizontal"],
	): TableHorizontalAlignment {
		const alignments: TableHorizontalAlignment[] = ["left", "center", "right"];
		const currentIndex = alignments.indexOf(currentAlignment ?? "left");
		const nextIndex = (currentIndex + 1) % alignments.length;

		return alignments[nextIndex] ?? "left";
	}

	private getNextVerticalAlignment(
		currentAlignment: TableColumnAlignment["vertical"],
	): TableVerticalAlignment {
		const alignments: TableVerticalAlignment[] = ["top", "middle", "bottom"];
		const currentIndex = alignments.indexOf(currentAlignment ?? "top");
		const nextIndex = (currentIndex + 1) % alignments.length;

		return alignments[nextIndex] ?? "top";
	}

	private getHorizontalAlignmentIcon(
		alignment: TableColumnAlignment["horizontal"],
	): string {
		switch (alignment) {
			case "center":
				return "align-center";
			case "right":
				return "align-right";
			case "left":
			default:
				return "align-left";
		}
	}

	private getVerticalAlignmentIcon(
		alignment: TableColumnAlignment["vertical"],
	): string {
		switch (alignment) {
			case "middle":
				return "align-center-vertical";
			case "bottom":
				return "align-end-vertical";
			case "top":
			default:
				return "align-start-vertical";
		}
	}

	private getHorizontalAlignmentLabel(alignment: TableColumnAlignment): string {
		switch (alignment.horizontal) {
			case "left":
				return this.plugin.t("alignmentLeft");
			case "center":
				return this.plugin.t("alignmentCenter");
			case "right":
				return this.plugin.t("alignmentRight");
			default:
				return this.plugin.t("alignmentLeft");
		}
	}

	private getVerticalAlignmentLabel(alignment: TableColumnAlignment): string {
		switch (alignment.vertical) {
			case "top":
				return this.plugin.t("alignmentTop");
			case "middle":
				return this.plugin.t("alignmentMiddle");
			case "bottom":
				return this.plugin.t("alignmentBottom");
			default:
				return this.plugin.t("alignmentTop");
		}
	}
}
