export class Component {
	private readonly cleanups: Array<() => void> = [];

	register(callback: () => void): void {
		this.cleanups.push(callback);
	}

	registerDomEvent(
		element: EventTarget & {
			addEventListener?: typeof window.addEventListener;
			removeEventListener?: typeof window.removeEventListener;
		},
		type: string,
		listener: EventListenerOrEventListenerObject,
		options?: AddEventListenerOptions | boolean,
	): void {
		element.addEventListener?.(type, listener, options);
		this.register(() => {
			element.removeEventListener?.(type, listener, options);
		});
	}

	registerEvent(callback: () => void): void {
		this.register(callback);
	}

	registerInterval(intervalId: number): void {
		this.register(() => window.clearInterval(intervalId));
	}

	load(): void {}

	unload(): void {
		for (const cleanup of this.cleanups.splice(0).reverse()) {
			cleanup();
		}
	}
}

export class TFile {
	path = "";
}

export class MarkdownView {
	file: TFile | null = null;
	containerEl = document.createElement("div");

	getMode(): string {
		return "preview";
	}
}

export class MarkdownRenderChild extends Component {
	constructor(public readonly containerEl: HTMLElement) {
		super();
	}
}

export class Notice {
	static notices: string[] = [];

	constructor(public readonly message: string) {
		Notice.notices.push(message);
	}
}

export class Plugin extends Component {
	app: App;

	constructor(app?: App) {
		super();
		this.app = app ?? new App();
	}

	registerMarkdownPostProcessor(): void {}
	addCommand(): void {}
	addSettingTab(): void {}
}

export class App {
	workspace = {
		on: () => () => undefined,
		getActiveViewOfType: () => null,
		getLeavesOfType: () => [],
		getRightLeaf: () => null,
		revealLeaf: async () => undefined,
	};

	vault = {
		getAbstractFileByPath: () => null,
		read: async () => "",
		modify: async () => undefined,
	};

	metadataCache = {
		getFileCache: () => null,
	};
}

export class PluginSettingTab {
	containerEl = document.createElement("div");

	constructor(
		public readonly app: App,
		public readonly plugin: Plugin,
	) {}
}

export class Setting {
	settingEl = document.createElement("div");
	nameEl = document.createElement("div");
	descEl = document.createElement("div");
	controlEl = document.createElement("div");

	constructor(public readonly containerEl: HTMLElement) {
		this.settingEl.className = "setting-item";
		this.nameEl.className = "setting-item-name";
		this.descEl.className = "setting-item-description";
		this.controlEl.className = "setting-item-control";
		this.settingEl.append(this.nameEl, this.descEl, this.controlEl);
		containerEl.append(this.settingEl);
	}

	setName(name: string): this {
		this.nameEl.textContent = name;
		return this;
	}

	setDesc(desc: string): this {
		this.descEl.textContent = desc;
		return this;
	}

	setClass(className: string): this {
		this.settingEl.classList.add(className);
		return this;
	}

	addToggle(
		callback: (toggle: {
			setValue: (value: boolean) => {onChange: (handler: (value: boolean) => unknown) => void};
		}) => void,
	): this {
		callback({
			setValue: () => ({
				onChange: () => undefined,
			}),
		});
		return this;
	}

	addSlider(
		callback: (slider: {
			setLimits: (
				min: number,
				max: number,
				step: number,
			) => {
				setDynamicTooltip: () => {
					setValue: (value: number) => {onChange: (handler: (value: number) => unknown) => void};
				};
			};
		}) => void,
	): this {
		callback({
			setLimits: () => ({
				setDynamicTooltip: () => ({
					setValue: () => ({
						onChange: () => undefined,
					}),
				}),
			}),
		});
		return this;
	}

	addDropdown(
		callback: (dropdown: {
			addOption: (value: string, label: string) => unknown;
			setValue: (value: string) => {onChange: (handler: (value: string) => unknown) => void};
		}) => void,
	): this {
		callback({
			addOption: () => undefined,
			setValue: () => ({
				onChange: () => undefined,
			}),
		});
		return this;
	}

	addText(
		callback: (text: {
			inputEl: HTMLInputElement;
			setPlaceholder: (value: string) => {
				setValue: (value: string) => {onChange: (handler: (value: string) => unknown) => void};
			};
		}) => void,
	): this {
		const inputEl = document.createElement("input");
		let changeHandler: ((value: string) => unknown) | null = null;
		inputEl.addEventListener("input", () => {
			changeHandler?.(inputEl.value);
		});
		this.controlEl.append(inputEl);
		callback({
			inputEl,
			setPlaceholder: (value: string) => {
				inputEl.placeholder = value;
				return {
					setValue: (nextValue: string) => {
						inputEl.value = nextValue;
						return {
							onChange: (handler: (value: string) => unknown) => {
								changeHandler = handler;
							},
						};
					},
				};
			},
		});
		return this;
	}

	addExtraButton(
		callback?: (button: ExtraButtonComponent) => void,
	): this {
		callback?.(new ExtraButtonComponent(this.settingEl));
		return this;
	}

	addButton(
		callback?: (button: ButtonComponent) => void,
	): this {
		callback?.(new ButtonComponent(this.settingEl));
		return this;
	}
}

export class WorkspaceLeaf {
	view: unknown = null;

	async setViewState(): Promise<void> {}
}

export class ItemView extends Component {
	contentEl = document.createElement("div");

	constructor(public readonly leaf: WorkspaceLeaf) {
		super();
	}
}

export class ButtonComponent {
	buttonEl = document.createElement("button");

	constructor(containerEl?: HTMLElement) {
		containerEl?.append(this.buttonEl);
	}

	setIcon(): this { return this; }
	setTooltip(): this { return this; }
	setButtonText(): this { return this; }
	setCta(): this { return this; }
	onClick(): this { return this; }
}

export class ExtraButtonComponent extends ButtonComponent {
	extraSettingsEl = document.createElement("div");
}

export function setIcon(): void {}

export const editorInfoField = Symbol("editorInfoField");
export const editorLivePreviewField = Symbol("editorLivePreviewField");

export interface MarkdownFileInfo {
	file?: TFile | null;
}

export interface MarkdownPostProcessorContext {
	sourcePath: string;
	addChild(child: MarkdownRenderChild): void;
	getSectionInfo(el: HTMLElement): {lineStart: number} | null;
}
