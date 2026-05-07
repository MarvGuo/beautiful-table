# Beautiful Table CSS 维护说明

本文档记录 `styles.css` 的分层意图、危险规则和修改检查清单。

它的目标不是解释每一条 CSS，而是回答一个更实际的问题：

- **哪些样式可以放心整理**
- **哪些样式看起来普通，但实际绑定了 Obsidian 的 DOM 行为**
- **改完以后应该跑哪些测试、手动看哪些场景**

## 维护原则

当前 CSS 的优先级是：

1. 先保证 Obsidian Reading Mode 和 Live Preview 都稳定。
2. 再保证宽表滚动、Live Preview 选中高亮、行列 handle、拖拽目标边框不被裁剪或错位。
3. 最后才做选择器合并、规则压缩、视觉微调。

如果某条规则影响下面这些区域，默认按高风险处理：

- `.beautiful-table-scroll-container`
- `.table-wrapper`
- `.cm-table-widget`
- `.cm-embed-block.cm-table-widget.markdown-rendered`
- `th.mod-active-row-handle`
- `th.mod-active-col-handle`
- `.table-cell-wrapper`
- `.math`
- `mjx-container.MathJax`

## CSS 分层

`styles.css` 当前按 9 层组织。

### 1. Theme tokens

位置：

- `styles.css`

职责：

- 定义表格颜色、边框、阴影、间距和状态 token。
- 浅色 / 深色主题只覆盖颜色和阴影，不重复结构性布局值。

当前关键 token：

- `--beautiful-table-block-margin`
- `--beautiful-table-cell-padding`
- `--beautiful-table-compact-cell-padding`
- `--beautiful-table-scroll-padding`
- `--beautiful-table-live-preview-scroll-padding`
- `--beautiful-table-live-preview-margin`

维护建议：

- 新增可复用间距时，优先放进 token。
- 不要把 Live Preview 专用间距散落到多个选择器里。
- 不要让 dark theme 重写结构性 token，除非确实是主题差异。

### 2. Native Obsidian table baseline before plugin binding

职责：

- 在插件还没完成 DOM 绑定前，让原生 Obsidian 表格有一个接近插件的基础外观。
- 降低 Reading Mode 首次渲染时的原生表格闪动感。

维护建议：

- 这里只处理未带 `data-beautiful-styled` 的表格。
- 不要引入需要 JS 状态才能成立的样式。
- 不要把滚动容器相关规则放到这一层。

### 3. Styled table shell shared by Reading Mode and Live Preview

职责：

- 定义 `.beautiful-table-native` 表格壳：边框、圆角、背景、阴影、基础布局。

维护建议：

- 这里是阅读模式和编辑模式共用的视觉基础。
- 如果只修 Live Preview，不要优先改这一层。
- `border-collapse: separate` 和 `border-spacing: 0` 是圆角、边框和单元格边线的基础，不要轻易移除。

### 4. Scroll container

职责：

- `.beautiful-table-scroll-container` 负责横向滚动。
- 表格本体负责视觉样式，不负责裁剪和滚动。

关键契约：

- 默认 `overflow-x: hidden`，短表不能有轻微横向滑动。
- 只有带 `is-beautiful-table-scrollable` 时才切到 `overflow-x: auto`。
- 保留 `--beautiful-table-scroll-padding`，避免 Live Preview active 高亮被 overflow 裁掉。
- 横向滚动判断必须使用真实可视约束宽度；限制行宽时不要被更宽的 `.cm-content` 误导。
- 如果 `.beautiful-table-scroll-container.scrollWidth > clientWidth`，即使 `table.style.width` 看起来没超过容器，也要启用滚动，避免右边框被裁掉。

维护建议：

- 不要把 `overflow-x: auto` 放到默认容器上。
- 不要把滚动职责移动回 `table`。
- 不要删除滚动容器 padding，Live Preview 选中高亮可能会被切掉。

### 5. Reading Mode and Live Preview adapters

职责：

- 处理 Reading Mode 和 Live Preview 的 DOM 差异。
- Live Preview 需要保护 Obsidian 原生 table editor 的结构假设。

关键契约：

```html
<div class="cm-embed-block cm-table-widget markdown-rendered">
  <div class="beautiful-table-scroll-container">
    <div class="table-wrapper">
      <table class="beautiful-table-native">...</table>
    </div>
  </div>
</div>
```

`.table-wrapper` 必须继续直接包住 `table`。

不要改成：

```html
<div class="table-wrapper">
  <div class="beautiful-table-scroll-container">
    <table class="beautiful-table-native">...</table>
  </div>
</div>
```

这个错误结构会让 Obsidian 原生紫色拖拽目标边框错位。

维护建议：

- 不要把 `.beautiful-table-scroll-container` 插进 `.table-wrapper` 和 `table` 中间。
- 不要删除 `.table-wrapper:has(...)` 和 `.beautiful-table-scroll-container > .table-wrapper` 的 `overflow: visible`。
- Live Preview 的上下和左侧留白由 `--beautiful-table-live-preview-scroll-padding` 接管，避免 handle 被裁掉。
- `.cm-embed-block.cm-table-widget.markdown-rendered:has(.beautiful-table-scroll-container)` 的上下 padding 清零是为了避免双重留白。

### 6. Styled table cells and alignment

职责：

- 定义单元格 padding、边线、背景、垂直对齐和水平对齐。

维护建议：

- 普通单元格 padding 使用 `--beautiful-table-cell-padding`。
- 紧凑单元格 padding 使用 `--beautiful-table-compact-cell-padding`。
- 普通文本应通过 `overflow-wrap: anywhere` 在窄列内断行；Live Preview 单元格编辑态里的嵌套 CodeMirror 节点也要继承这套窄作用域规则，避免点击编辑后长 token 回到单行横向裁切。
- 不要把换行规则套成强制影响 MathJax 内部结构的全后代规则。
- 水平对齐不能写成全后代继承，例如不要恢复：

```css
td[data-beautiful-horizontal-align] * {
  text-align: inherit;
}
```

这会污染 MathJax 内部结构，破坏 `aligned`、`cases`、矩阵等公式内部排版。

### 7. Table states, handles, stripes, and active highlight

职责：

- 表格状态类、紧凑模式、表头行、表头列、斑马纹、hover、Live Preview active 高亮、圆角。
- Live Preview 行列 handle 的兼容样式。

关键契约：

- `th.mod-active-row-handle` / `th.mod-active-col-handle` 必须保持 `padding: 0`。
- 实际内容 padding 放在内层 `.table-cell-wrapper`。
- 紧凑模式也只改 `.table-cell-wrapper` 的 padding。

原因：

- Obsidian 原生 handle 和拖拽目标边框会依赖自己的单元格盒模型。
- 如果直接给 handle th 加 padding，handle 位置和紫色目标边框都可能偏。

维护建议：

- 不要把 handle 规则和普通 th padding 合并。
- 不要删除 “Keep Obsidian's handle cell padding split intact...” 注释。
- Reading Mode 是 display-only，不应显示 active 高亮；active 相关视觉只应随 Live Preview 可编辑选中态出现。

### 8. Sidebar layout and column controls

职责：

- 表格设置侧栏布局。
- 列宽输入、对齐按钮、列拖拽控件、移动端窄宽布局。

维护建议：

- 这部分相对低风险，但会影响交互手感。
- 修改拖拽相关类时，要测试长按拖动列配置。
- 不要让 input / button 触发拖拽。
- 列宽上下步进按钮默认隐藏，只在 `(pointer: coarse)` 触屏指针环境显示；不要用 JS 平台判断替代这个 CSS 能力判断。
- 中窄侧栏下，列宽 input 和对齐 / 步进控件保持同一行，整组控件靠右，并把 input 控制在较短宽度；桌面端不要为隐藏的步进按钮预留列，避免比最窄档大一级时标签空间被挤掉。
- 最窄侧栏下，列宽 input 和对齐 / 步进控件保持同一行；input 可以收缩，但不要重新设回 `grid-column: 1 / -1`。
- 窄侧栏下，标记为 `.beautiful-table-sidebar-table-style-toggle` 的普通 toggle 设置保持标题左、控件右；卡片保留接近 slider 设置的高度，标题最多显示两行。
- 不要把普通 sidebar `setting-item` 的视觉层次完全交给 Obsidian 宿主主题。移动端 / iPad 上默认分隔线可能很淡，普通设置项需要插件自己提供轻量背景、边框、圆角和微弱阴影，否则会直接融进白色侧栏背景里。

### 9. Renderer fallback styles

职责：

- 兜底支持非标准 Obsidian scope 下的 renderer-created tables。
- 它和上面的 scoped rules 有重复，但不是完全冗余。
- 部分无模式差异的状态规则可以提升到第 7 层通用选择器，例如 compact、header、border edge、Live Preview active shadow 和圆角。

维护建议：

- 不要只因为看起来重复就删除。
- 如果要删，需要先补一个能覆盖 fallback DOM 的测试。
- 留在第 9 层的规则应主要承担 renderer fallback 独有兜底。
- 提升到前面分层的规则必须同时保留 scoped selector，避免降低 Obsidian 主路径特异性。

## 危险规则清单

| 区域 | 风险 | 典型坏结果 | 修改要求 |
| --- | --- | --- | --- |
| `.beautiful-table-scroll-container` | 高 | 短表也能横向轻微滑动，或宽表滑不动 | 必须跑横向滚动测试，并手动看短表 / 宽表 |
| `.beautiful-table-scroll-container.is-beautiful-table-scrollable` | 高 | 宽表无法完整滑出屏幕外内容 | 不要把 `overflow-x: auto` 移到默认容器 |
| `.table-wrapper` 包裹关系 | 高 | Live Preview 紫色拖拽目标边框错位 | 必须保持 `.table-wrapper` 直接包 `table` |
| `.cm-table-widget` overflow | 高 | 行 / 列 handle 被裁掉 | 改完必须手动看编辑模式 handle |
| `.cm-embed-block.cm-table-widget.markdown-rendered` padding | 高 | 表格上方列 handle 或左侧行 handle 被遮挡 | 不要和滚动容器 padding 重复叠加 |
| `th.mod-active-row-handle` / `th.mod-active-col-handle` | 高 | handle 轻微偏移，拖拽边框错位 | th 保持 `padding: 0` |
| `.table-cell-wrapper` in active handle | 高 | handle 内容间距异常或边框不贴合 | 内容 padding 只放内层 wrapper |
| `td[data-beautiful-horizontal-align]` | 高 | 公式内部对齐被破坏 | 不要使用全后代 `*` 继承 |
| `.math` / `mjx-container.MathJax` | 高 | 公式不能作为整体居中 / 右对齐 | 只移动公式整体，不动 MathJax 内部节点 |
| renderer fallback | 中 | 非标准渲染路径样式缺失 | 删除前先补 fallback DOM 测试 |
| sidebar drag classes | 中 | 侧栏列拖拽误触或无法拖动 | 手动测试列拖拽 |

## 推荐修改流程

### 低风险修改

适合直接做：

- 增加注释。
- 增加 token。
- 把重复数值替换为已有 token。
- 调整文档。
- 增加契约测试。

建议验证：

```bash
npm test -- --run test/unit/table-style.unit.test.ts
```

### 中风险修改

包括：

- 合并重复选择器。
- 移动某一组规则的位置。
- 调整 sidebar 控件布局。
- 修改 fallback rules。

建议验证：

```bash
npm test -- --run test/unit/table-style.unit.test.ts
npm test -- --run test/integration/live-preview-controller.integration.test.ts
```

还需要手动看：

- Reading Mode 点击表格后不出现选中高亮。
- Live Preview 表格选中高亮。
- 短表是否不能横向轻微滑动。
- 宽表是否能完整横向滚动。

### 高风险修改

包括：

- 改 `.table-wrapper` 和滚动容器的 DOM 层级。
- 改 Live Preview handle 相关 padding / overflow。
- 改 MathJax 对齐选择器。
- 改 active table 高亮的 margin / shadow。

建议验证：

```bash
npm test
npm run build
```

还需要手动看：

- 编辑模式短表：选中不同单元格，列宽不跳。
- 编辑模式宽表：能横向滚动，handle 不被裁剪。
- 编辑模式拖动列 handle：紫色目标边框贴合目标列。
- 编辑模式拖动行 handle：紫色目标边框贴合目标行。
- 阅读模式点击表格：不出现 active 高亮，也不进入可编辑选择态。
- 公式列居中 / 右对齐：公式整体移动，内部对齐不乱。

## 当前测试入口

主要 CSS 契约测试：

- `test/unit/table-style.unit.test.ts`

覆盖内容：

- 滚动容器创建与清理。
- 短表不启用横向滚动。
- 宽表启用横向滚动并锁定可视宽度。
- Reading Mode 使用 preview 可视宽度。
- Live Preview 使用 editor content 可视宽度。
- Live Preview 包住 `.table-wrapper`，不插入 `.table-wrapper` 和 `table` 中间。
- 横向滚动 CSS 默认 hidden，滚动态 auto。
- 滚动态必须显式 `overflow-y: hidden`。不要依赖默认 `overflow-y: visible`，因为同一元素一旦 `overflow-x: auto`，浏览器实际可能把 y 轴也算成可滚，从而在 iPad 斜向拖动时吃到纵向手势并出现回弹。
- Live Preview handle padding / overflow 契约。
- CSS 分区顺序。
- 间距 token 集中管理。
- renderer fallback 在非 Obsidian 标准 scope 下仍保留基础表格、单元格、compact、header 契约。
- compact、header、border edge、Live Preview active shadow 和圆角已提升为第 7 层通用状态规则，同时继续覆盖 renderer fallback 表格。
- 窄列普通文本会在单元格内换行，长英文和下划线 token 不应直接顶出格子；Live Preview 单元格编辑态也应保持同样换行行为；MathJax-like inline-block 等固定内容仍可保持自身溢出。
- MathJax 对齐不污染内部节点。
- 列宽 step buttons 默认隐藏，并在 coarse pointer 设备上显示。
- 中窄侧栏下列宽 input 使用 `minmax(72px, 96px)`，整组控件靠右；桌面端只预留两个对齐按钮列，触屏 coarse pointer 才预留四个按钮列。
- 最窄侧栏下列宽 input 与控件保持同排，避免列宽卡片被拆成两行。
- 窄侧栏下普通 toggle 设置保持内联布局，标题最多两行，列宽行和 slider 不套用该规则。
- 普通 sidebar 设置项在移动端视口下仍保持非透明背景、1px 边框、圆角和轻阴影，不会和白色侧栏背景融为一体。

相关集成测试：

- `test/integration/live-preview-controller.integration.test.ts`
- `test/integration/table-controller.integration.test.ts`

覆盖内容：

- Live Preview 绑定 / 重绑。
- 临时选中 class 不污染列宽。
- 公式列宽和对齐行为。

## JSDOM 测不到的内容

下面这些问题只能通过契约测试降低风险，不能完全靠 JSDOM 证明：

- Obsidian 原生紫色拖拽目标边框是否视觉贴合。
- 行 / 列 handle 是否被真实编辑器容器裁剪。
- Reading Mode 点击表格是否错误出现 active shadow。
- 横向滚动条在真实 Obsidian 桌面端 / 移动端的手感。
- MathJax CHTML 在不同主题字体下的精确宽度。

因此，高风险 CSS 改动后仍然需要 Obsidian 手动实测。

## 手动回归清单

建议保留一个测试文档，至少包含：

### 小表

```md
| A1  | B1  |
| --- | --- |
|     |     |
```

检查：

- reset 后列宽稳定。
- 选中任意单元格后列宽不跳。
- 短表不能轻微横向滑动。

### 宽表

```md
| A | B | C | D | E | F |
| --- | --- | --- | --- | --- | --- |
| very long content | very long content | very long content | very long content | very long content | very long content |
```

检查：

- 宽表出现横向滚动。
- 能把屏幕外内容完整滑进来。
- Live Preview 选中高亮不被滚动容器裁掉。
- iPad / 触屏设备上，在宽表里斜向拖动时，不应出现“横向滚动同时伴随纵向被拽动，最后又弹回”的手感。

### 移动端侧栏

检查：

- iPad / 移动端侧栏里，普通 `Table Style` 开关项仍有可见卡片边界，不会直接融进白色背景。
- 普通设置项的边框和阴影是轻量的，不会把桌面端侧栏做得过重。
- 列宽配置项的 active / header / drop-target 状态层次仍然高于普通设置项。

### Live Preview 拖拽

检查：

- 拖动列 handle，紫色目标边框贴合目标列。
- 拖动行 handle，紫色目标边框贴合目标行。
- 列 handle 上方不被遮挡。
- 行 handle 左侧不被遮挡。

### 阅读模式只读

检查：

- 点击表格时，不出现 active 高亮。
- 点击表格时，不打开可编辑侧栏。

### 公式表格

```md
| Formula | Note |
| --- | --- |
| $$\begin{aligned} a &= b \cr c &= d \end{aligned}$$ | ok |
```

检查：

- reset 宽度不会越点越宽。
- 列居中时，公式整体居中。
- `aligned` 内部等号对齐不被破坏。

### 图片表格

```md
| A1  | B1                                                      |     |
| --- | ------------------------------------------------------- | --- |
|     | ![描述](https://pic0.sucaisucai.com/11/50/11050520_2.jpg) |     |
|     |                                                         |     |
```

检查：

- 连续 reset 不会让图片列越点越宽。
- 点击图片链接进入 Live Preview 单元格编辑态时，列宽不会从小逐步撑大。
- 有显式 `width` attribute 或 inline `style.width` 的媒体仍可作为 fixed content demand。
- 没有显式宽度的响应式图片会得到稳定 soft width hint；reset 后图片列应有基本预览宽度，而不是只按短表头算到很窄。

## 下一步收敛建议

推荐继续按小步推进：

1. 继续 token 化颜色、半径、阴影中重复但语义清晰的值。
2. 继续小步合并 scoped rules 和 fallback rules 中无模式差异的重复部分。
3. 给合并后的 renderer fallback 补更细的 DOM 契约测试。
4. 最后再评估是否拆分 CSS 文件。

不要优先做大规模选择器重排。这个项目的 CSS 债务不是“代码不好看”的问题，而是 Obsidian 的 DOM 兼容契约比较脆。
