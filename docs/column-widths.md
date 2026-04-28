# Beautiful Table 列宽测量与稳定性说明

本文档说明 Beautiful Table 当前如何计算、保存和刷新列宽，以及相关测试覆盖哪些场景。

它的目标是让后续维护者能快速判断：

- 某个 DOM 是否应该参与列宽测量
- 某次重新绑定是否应该刷新自动列宽
- 哪些 Obsidian 临时编辑态必须过滤
- 继续拆分 `column-widths.ts` 时应该保留哪些契约

## 核心入口

主要代码：

- `src/styles/column-widths.ts`
- `src/styles/cell-text-metrics.ts`
- `src/styles/column-width-resolver.ts`
- `src/styles/fixed-content-metrics.ts`
- `src/styles/transient-measurement-filter.ts`
- `src/core/table-binding-store.ts`
- `src/core/table-style-store.ts`
- `src/core/table-controller.ts`

主要入口链路：

```text
BeautifulTableController.bindTableElement(...)
  → BeautifulTableBindingStore.measureColumnWidths(...)
  → buildBestFitColumnWidths(tableEl)
  → resolveColumnWidths(...)
  → BeautifulTableStyleStore.syncAutoColumnWidthsIfUnmodified(...)
```

手动 reset 链路：

```text
BeautifulTableController.resetTableStyle(...)
  → BeautifulTableBindingStore.getMeasuredColumnWidths(...)
  → buildBestFitColumnWidths(tableEl)
  → resolveColumnWidths(...)
  → BeautifulTableStyleStore.resetTableStyleState(...)
```

首次选择链路：

```text
BeautifulTableController.selectTable(...)
  → BeautifulTableStyleStore.initializeColumnWidthsOnce(...)
```

## 输入与输出

输入：

- 一个已经由 Obsidian 渲染出来的 `HTMLTableElement`
- 表格当前所在的真实 DOM 上下文
- 表格内当前可见内容，包括文本、公式、图片等

输出：

- `string[]`
- 每一项是归一化后的像素宽度，例如 `["120px", "180px"]`

当前只支持像素列宽。

## 列宽生命周期

### 1. 首次初始化

当表格第一次被选中，并且还没有保存过样式时：

- 插件测量当前表格内容
- 生成初始列宽
- 写入 `tableStylesById[stableId].columnWidths`
- 同时记录一份 `autoMeasuredColumnWidthsByStableId`

这样后续可以判断用户有没有手动改过列宽。

### 2. 自动刷新

重新绑定表格时，插件会再次测量列宽，但只有满足下面条件才会刷新保存值：

- 当前表格已有样式状态
- 本次测量有结果
- 曾经存在自动测量记录
- 当前保存列宽仍等于上一轮自动测量列宽
- 当前表格没有刚经历列顺序 remap / move

如果用户手动改过列宽，当前保存列宽就不再等于自动测量记录，因此不会被自动覆盖。

这个策略主要服务两个场景：

- 公式从空单元格渲染完成后，需要自动撑开列宽
- 真实内容变宽时，可以在“仍处于自动列宽状态”下刷新

自动刷新只负责扩宽，不负责收窄：

- 如果本次测量结果比上一轮自动列宽更窄，会保留原列宽
- 如果某一列变宽、另一列变窄，只扩宽变宽的列，其他列保持原值
- 需要主动收窄时，使用 reset 重新测量

这样可以避免 Live Preview 行 / 列拖拽重排过程中的过渡 DOM 临时缺少长内容，导致表格先变窄再恢复。

列顺序发生变化后，插件会把已有列宽按新列顺序 remap / move，让列宽跟随“列本身”移动，而不是固定在屏幕上的第几列。

这同时覆盖两类入口：

- 插件自己的列移动命令。
- Obsidian 原生 Live Preview 列交换。

这里的关键不是只看列宽数值，而是先正确识别“哪一列是哪一列”。Live Preview 原生拖拽期间，Obsidian 可能临时污染 header DOM，让 raw `th.textContent` 变成 `NotesNotes` / `PriorityPriority`。因此列签名在 header 行必须使用可见表头文本作为身份来源；body 单元格仍可使用正常文本。否则列顺序判断会把真实交换误判成无变化，导致保存的列宽停在原位置。

无论哪一种入口，都会锁住自动扩宽，直到用户执行 reset 重新建立自动测量基线。

这么做是为了避免连续交换列、撤销、重做时，后续 settled sync 再次按当前 DOM 重新扩宽，导致列宽在多次 undo 后逐步漂移；同时避免列移动后宽列内容落到窄列里。

### 3. 手动 reset

点击 reset 时：

- 插件重新测量当前内容
- 用测量结果覆盖当前表格样式
- 同时更新自动测量记录

reset 是用户明确操作，因此允许重算。

### 4. 手动输入列宽

用户在侧栏输入或调整列宽后：

- 保存列宽更新
- 自动测量记录不会同步成这个手动值
- 后续重新绑定不会自动覆盖用户输入

侧栏列宽输入框有两类提交时机：

- 手动键入数字时，输入过程中的中间值不会立即提交。例如从 `100` 改成 `80` 时，删掉最后一个 `0` 得到的临时 `10` 不会立刻让表格缩到 `10px`。
- 输入框失焦或按 Enter 时，提交最终值并刷新表格宽度。
- 按 Escape 会撤回到上一次已提交值并退出编辑。
- 使用数字输入框的 ArrowUp / ArrowDown 步进时，会立即提交当前值，保留实时变化反馈。
- 侧栏的上下步进按钮默认隐藏，只在 `(pointer: coarse)` 触屏指针环境显示；桌面端主要使用键盘上下键和直接输入，降低侧栏视觉噪音。

另外，侧栏列宽输入框聚焦期间，Obsidian 可能把 active leaf 切到右侧栏。此时不应刷新并重建侧栏 DOM，否则第一次点击输入框会出现“先聚焦、随后 input 被移除、焦点掉到 body”的体验问题。

## 测量流程

`buildBestFitColumnWidths(tableEl)` 的大致流程：

1. 临时移除 Obsidian 的瞬时 table class。
2. 读取表格列数。
3. 计算可用容器宽度。
4. 分析每一列的内容 profile。
5. 得到每列的最小宽度、期望宽度、最大宽度和权重。
6. 在可用宽度内分配列宽。
7. 对极端相邻列宽做平滑。
8. 输出像素宽度字符串。

## 可用宽度来源

候选来源：

1. Live Preview：`.markdown-source-view.mod-cm6 .cm-content`
2. Reading Mode：`.markdown-preview-sizer`
3. 其他渲染区域：`.markdown-rendered`
4. 表格父元素
5. 表格自身宽度或窗口宽度 fallback

列宽计算和横向滚动判断都不应该写死 “700px” 或直接读取 Obsidian 的限制行宽设置。更稳的策略是从候选容器里测量当前 DOM 的实际宽度，并使用最窄的有效可视约束。

这样可以同时覆盖：

- 自由行宽：候选容器整体较宽，最窄有效值仍然足够大。
- 限制行宽：`.cm-content` 可能仍很宽，但 `.cm-table-widget` / `.markdown-rendered` 会反映约 700px 的真实可视盒子。
- 分栏、缩放、主题差异和移动端：不依赖固定数值。

横向滚动还要看 `.beautiful-table-scroll-container.scrollWidth > clientWidth`。Live Preview 的 handle padding / margin 可能让表格本体宽度小于容器宽度，但右边框仍被滚动容器裁掉。

## 单元格内容 profile

每个单元格会被分析成一个 profile：

- `kind`
- `normalizedText`
- `visualLength`
- `longestAtomLength`
- `wrapFriendlyLength`
- `fixedContentWidthPx`
- `horizontalSpacingPx`
- `minWidthPx`
- `preferredWidthPx`
- `maxWidthPx`
- `weight`

### 内容类型

当前分类：

- `empty`
- `text`
- `number`
- `code`
- `url`
- `math`
- `media`
- `mixed`

分类会影响：

- 是否允许换行友好收缩
- 最大宽度上限
- 列权重
- fixed content 是否优先

## 文本测量

文本测量使用规范化后的文本：

- 合并连续空白
- 去除首尾空白
- tab 按多个空格处理
- 中文 / 全角字符按更宽的视觉长度计算
- 英文单词、路径、URL、代码片段作为原子片段处理

文本不会简单按源码字符数直接决定列宽。

这样可以避免：

- 一个很长路径把整张表撑爆
- 数字列过宽
- 中文说明列过窄

## 公式测量

公式列宽不以 TeX 源码长度为主。

优先顺序：

1. MathJax 渲染节点的固有宽度
2. MathJax 内部 `width` / `min-width` 样式
3. 渲染盒子的 `getBoundingClientRect()` / `scrollWidth` / `clientWidth`
4. 兜底为普通文本测量

相关节点：

- `mjx-container`
- `.math`

注意：

- 如果 `.math` 内部已经包含 `mjx-container`，只测内部 MathJax 容器，避免重复计数。
- 表格公式源码规范化会减少 `<br>` 和多行源码对测量的干扰。

## 媒体测量

媒体内容目前会作为 fixed content 宽度参与测量。

覆盖元素：

- `img`
- `svg`
- `canvas`
- `video`
- `iframe`

测量来源：

- `width` attribute
- inline `style.width` / `style.minWidth` 中的 `px` / `em` / `rem` 固有长度

没有显式宽度的响应式媒体不会使用当前 `getBoundingClientRect().width` 作为 fixed content demand。否则图片在 `max-width: 100%` 一类响应式样式下会形成反馈循环：当前列越宽，图片渲染越宽，下一次 reset 又把列量得更宽。

但响应式媒体也不能完全当空内容处理。没有显式宽度的图片 / 视频等媒体会得到一个稳定的 soft width hint，目前是 `180px`。这个 hint 只进入 preferred / desired width，不进入 minimum width：

- reset 时图片列会倾向于给出可预览的宽度，例如 `A1 | B1(图片) | 空列` 中的图片列不会只按 `B1` 算到很窄。
- 窄屏或多列表格仍可以继续压缩，不会因为响应式图片强行撑出巨大最小宽度。
- hint 不读取当前渲染盒子宽度，因此连续 reset 和图片加载完成前后不会形成反馈循环。

在 MathJax 内部的媒体节点会被排除，避免和公式测量重复。

## 必须忽略的临时 DOM

列宽测量要尽量基于“稳定表格内容”，不能被 Obsidian 编辑态瞬时结构污染。

### 临时 class

测量前会临时移除这些 class，测量后再恢复：

- `is-selected`
- `is-dragging`
- `mod-active-row-handle`
- `mod-active-col-handle`
- `mod-dragging`
- `start`
- `end`
- `top`
- `bottom`

原因：

- 这些 class 可能改变盒模型、边框或测量宽度
- 它们只代表当前交互状态，不代表表格真实内容

### CodeMirror 临时编辑 DOM

测量文本前会在克隆 DOM 中移除这些节点：

- `.cm-active.cm-line`
- `.cm-line.cm-active`
- `.cm-editor`
- `.cm-scroller`
- `.cm-content`
- `.cm-cursor`
- `.cm-selectionLayer`
- `.cm-tooltip`
- `.cm-widgetBuffer`
- `.cm-formatting`

原因：

- Live Preview 编辑某个单元格时，Obsidian 会临时插入 CodeMirror 编辑行
- 如果把这段临时 DOM 当作单元格内容，会导致列宽跳变
- 典型表现是小表 `A1/B1` 中编辑 `A1` 后第一列突然变宽

## 典型故障与当前保护

### 小表编辑 header 后列宽跳变

示例：

```md
| A1  | B1  |
| --- | --- |
|     |     |
```

曾经的问题：

- 稳定态列宽约为 `77px / 76px`
- 编辑 `A1` 后第一列跳到约 `95px`
- 编辑 `B1` 后第二列跳到约 `94px`

根因：

- `.cm-active.cm-line` 被当成单元格真实文本参与测量

当前保护：

- 测量文本前移除 CodeMirror 临时编辑 DOM
- 单元测试覆盖 header 两格和 body 两个空格
- controller 集成测试覆盖不会触发自动宽度刷新

### 公式首次渲染后列宽过窄

曾经的问题：

- 空单元格输入公式后，刚离开光标时列宽仍很窄
- reset 后才恢复合理宽度

当前保护：

- 如果列宽仍处于自动测量状态，公式渲染完成后的重新绑定允许刷新列宽
- 如果用户手动改过列宽，则不覆盖

### 公式 reset 越点越宽

曾经的问题：

- 对含公式表格连续 reset，列宽越来越宽

当前保护：

- 优先测量 MathJax 固有宽度
- 不再把不断变化的源码 / DOM 包装重复计入
- 回归测试要求多次计算结果稳定

### Live Preview handle 污染列宽

曾经的问题：

- 选中某个行列 handle 后，临时 class 影响测量

当前保护：

- 测量前临时移除 Obsidian transient class
- 测量后恢复原 class

### Live Preview 原生拖拽污染列身份

曾经的问题：

- 原生列拖拽后，Obsidian 会短暂让 header 的 raw `textContent` 出现重复文本，例如 `NotesNotes` / `PriorityPriority`
- 旧的列签名直接读 `cell.textContent`，导致 DOM 签名和源码签名对不上
- 结果是 `columnOrderChange` 可能为 `null`，列宽没有跟随真实列交换

当前保护：

- header 行列签名使用可见表头文本
- body 行仍使用单元格文本参与签名，保留内容区分能力
- 测试同时覆盖“真实交换”和“只有污染、可见顺序未变”两个方向，避免误 remap

## 当前测试索引

### `test/unit/table-style.unit.test.ts`

列宽相关覆盖：

- `normalizeColumnWidth(...)` 像素列宽归一化
- `getColumnWidthInputValue(...)` 输入框显示值
- `buildBestFitColumnWidths(...)` 忽略 Obsidian transient selection / handle class
- 小表 `A1/B1 + 空行` 四种编辑状态不污染测量
- 小表即使处在较宽容器里，也保持内容驱动的紧凑列宽
- 数字列在说明列旁保持紧凑
- 路径 / 代码列不会压过说明列
- 媒体宽度作为 fixed content demand
- MathJax 渲染宽度优先于 TeX 源码长度
- 限制行宽下，`.cm-content` 比表格 widget 更宽时，宽表仍按真实可视盒子开启横向滚动
- Live Preview padding / margin 导致 `scrollWidth > clientWidth` 时，即使 `table.style.width` 小于容器，也会开启横向滚动，避免右边框被裁掉
- 公式列宽多次重算保持稳定
- Staff 这类多列表格的 resolver 结果不会超过可用容器宽度
- 极端相邻列宽会被平滑，避免单列过度吞掉空间

### `test/unit/fixed-content-metrics.unit.test.ts`

fixed content 测量覆盖：

- `.math` 包裹 `mjx-container` 时不会重复计算公式宽度
- MathJax 内部 `em` 单位 `min-width` 可以换算为像素
- 没有固有宽度时，会回退到 MathJax 渲染盒子宽度
- 图片等媒体的 `width` attribute 会作为 fixed content demand
- 没有显式宽度的响应式图片不会用当前渲染宽度参与 fixed content，避免 reset 越点越宽
- 没有显式宽度的响应式图片会获得稳定 soft width hint，避免 reset 后图片列只按短 header 算得过窄
- MathJax 内部媒体不会被媒体测量重复计入

### `test/unit/column-width-resolver.unit.test.ts`

resolver 纯函数覆盖：

- 小表在宽容器中不被强行拉满
- 宽内容表格在可用宽度不足时按权重分配列宽
- 极端相邻列宽比例会被平滑，且不会改变已解析出的总宽

### `test/unit/cell-text-metrics.unit.test.ts`

文本测量规则覆盖：

- 空白归一化
- CJK 宽字符按两个视觉单位计算
- 数字、日期、URL、路径类文本识别
- path-like 文本拆成较短 atomic segment，避免长路径撑爆列宽
- 中英文 prose 按标点、空格、CJK 字符拆分
- wrap-friendly length 保持在最长原子段和完整文本之间

### `test/unit/transient-measurement-filter.unit.test.ts`

临时 DOM 过滤覆盖：

- 测量期间临时移除 Obsidian table interaction classes
- 测量抛错后也能恢复被移除的 class
- CodeMirror 临时编辑 DOM 会从测量克隆里移除

### `test/integration/table-controller.integration.test.ts`

列宽相关覆盖：

- 空单元格公式渲染后可以刷新自动列宽
- 用户手动列宽不会被公式重新测量覆盖
- Live Preview handle class 不会触发自动列宽刷新
- 小表四种 CodeMirror 编辑态不会触发自动列宽刷新
- 表格样式 reset 会使用当前测量列宽
- Staff 这类宽内容表格在行 / 列重排的过渡测量中，不会因为临时短内容而自动收窄
- 旧 runtime key 迁移到 stable id 后，列宽仍保存到 stable id 下
- 原生 Live Preview 拖拽让 header `textContent` 出现重复文本时，列宽仍按可见列顺序 remap

### `test/unit/table-style-store.unit.test.ts`

列宽相关覆盖：

- 默认样式和保存样式归一化
- `tableStylesById` 优先于旧 `tableStyles`
- 样式 store 读写时保留列宽状态
- 自动列宽刷新只扩宽，不收窄
- 列顺序 remap 后不会继续自动扩宽，reset 后才恢复自动刷新

### `test/unit/table-binding-store.unit.test.ts`

列身份相关覆盖：

- header 行列签名使用可见表头文本，忽略 raw `textContent` 的原生拖拽重复文本
- `Notes` / `Priority` 真实交换时，即使两个 header 都被污染，也能检测出顺序变化
- 可见列顺序未变化时，重复 header 文本不会误触发列顺序 remap

### `test/e2e/beautiful-table-layout.spec.ts`

真实浏览器布局覆盖：

- Chromium 下 hidden header 文本会进入 raw `textContent`，但不会进入可见 `innerText`
- 污染 header 文本时，声明的 `colgroup` 列宽仍保持 remap 后的列顺序
- Live Preview active handle 的 padding 分层在真实 CSS 计算后仍保持 `th: 0`、`.table-cell-wrapper: cell padding`
- 宽表在真实 Chromium 中保持横向滚动，且 `.beautiful-table-scroll-container > .table-wrapper > table` 结构不被破坏
- 窄列下普通文本（空格文本、中文、长英文 token、下划线 token）会通过 `overflow-wrap: anywhere` 留在单元格内；Live Preview 单元格编辑态的嵌套 CodeMirror 文本也保持同样换行；MathJax-like inline-block 等固定宽度内容仍保持自身溢出行为

## 后续重构建议

`src/styles/column-widths.ts` 目前职责仍较多，后续可以继续拆成几块。

已拆出：

- `src/styles/transient-measurement-filter.ts`
   - Obsidian transient class 过滤
   - CodeMirror 临时编辑 DOM 过滤
- `src/styles/fixed-content-metrics.ts`
   - MathJax 宽度测量
   - 媒体宽度测量
- `src/styles/column-width-resolver.ts`
   - min / desired / max 约束应用
   - 权重分配
   - 相邻列宽平滑
- `src/styles/cell-text-metrics.ts`
   - 文本规范化
   - visual length
   - atomic segment
   - wrap-friendly length

后续可继续拆：

1. `column-widths.ts`
   - 保留对外入口 `buildBestFitColumnWidths(...)`
   - 组合上述模块

拆分顺序建议：

1. transient filter 已完成。
2. fixed content metrics 已完成。
3. resolver 已完成，并有独立纯函数测试守护。
4. text metrics 已完成，并有独立纯函数测试守护。

## 修改检查清单

改列宽逻辑后至少运行：

```bash
npm test -- --run test/unit/table-style.unit.test.ts
npm test -- --run test/integration/table-controller.integration.test.ts
```

如果改到 controller / store 自动刷新逻辑，运行：

```bash
npm test
```

如果改到 Live Preview CSS、滚动容器、handle padding 或真实浏览器布局行为，额外运行：

```bash
npm run test:e2e
```

需要手动看：

- 小表 `A1/B1 + 空行` 编辑四个单元格，列宽不跳。
- 空单元格输入公式，离开光标后列宽能跟随公式。
- 手动改过列宽后，公式渲染不覆盖用户设置。
- 宽表横向滚动仍能完整滑动。
- Live Preview 行列 handle 不被遮挡，拖拽目标边框不偏。
