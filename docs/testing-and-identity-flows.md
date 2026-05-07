# Beautiful Table 测试与关键流程整理

本文档用于快速回答三个问题：

1. 当前测试覆盖了哪些内容
2. 插件的关键运行流程是什么
3. 后续继续补测试时，应该优先补哪里

## 当前测试概览

- 当前测试框架：`Vitest` + 轻量 `Playwright`
- 当前测试目录：
  - `test/unit`
  - `test/integration`
  - `test/e2e`
- 当前 Vitest 测试文件数：`24`
- 当前 Vitest 测试总数：`243`
- 当前 Playwright E2E 文件数：`1`
- 当前 Playwright E2E 测试数：`7`
- 当前主要目标：
  - 保护表格样式状态不丢失
  - 保护 `stableId` 不错绑
  - 保护编辑模式 / 阅读模式切换时的绑定流程
  - 保护表格公式规范化链路
  - 保护公式列宽和公式整体对齐行为
  - 保护响应式图片列 reset 后既稳定又保留基本预览宽度
  - 保护宽表横向滚动行为
  - 保护列宽 resolver 的紧凑表、宽内容表和相邻比例分配边界
  - 保护 Live Preview 原生列拖拽时，表头临时 DOM 污染不会破坏列身份识别
  - 保护 Reading Mode 与 Live Preview 在行号轻微偏移时仍共享同一张表的样式身份

## 测试文件总览

当前测试可以按 8 个主题来看：

1. `identity / stableId`
2. `live preview 绑定与切换`
3. `reading mode 预样式与重绑`
4. `controller / store / DOM 样式`
5. `markdown 表格解析与列操作`
6. `table math 规范化与公式样式`
7. 宽表横向滚动
8. 真实浏览器布局 smoke

如果想快速找测试入口，建议按下面这个顺序读：

- 身份问题：先看 `test/integration/live-preview-controller.integration.test.ts`
- 阅读 / 编辑模式切换：先看 `test/integration/live-preview.integration.test.ts` 和 `test/integration/reading-mode.integration.test.ts`
- 数学公式：先看 `test/unit/markdown-table-math.unit.test.ts` 和 `test/integration/table-controller.integration.test.ts`
- 公式列宽 / 对齐：先看 `test/unit/table-style.unit.test.ts`
- 文本测量规则：先看 `test/unit/cell-text-metrics.unit.test.ts`
- 列宽 resolver：先看 `test/unit/column-width-resolver.unit.test.ts`
- fixed content 测量：先看 `test/unit/fixed-content-metrics.unit.test.ts`
- 宽表横向滚动：先看 `test/unit/table-style.unit.test.ts`
- 数据层 / store：先看 `test/unit/table-style-store.unit.test.ts`、`test/unit/table-binding-store.unit.test.ts`
- transient DOM 过滤：先看 `test/unit/transient-measurement-filter.unit.test.ts`
- 真实浏览器布局：先看 `test/e2e/beautiful-table-layout.spec.ts`

相关维护文档：

- 列宽测量、刷新生命周期和测试索引：`docs/column-widths.md`
- CSS 分层、危险规则和手动回归清单：`docs/css-maintenance.md`
- 表格公式规范化策略：`docs/table-math-normalization.md`
- 真实 Obsidian 手动回归步骤：`docs/manual-regression-checklist.md`

## 测试覆盖矩阵

### 1. Identity / stableId

核心文件：

- `src/identity/table-identity-resolver.ts`
- `src/identity/table-identity-store.ts`
- `src/identity/table-context-anchor.ts`
- `src/identity/table-fingerprint.ts`

已覆盖场景：

- 精确行命中时复用原 `stableId`
- 表格位置移动后，仍能通过指纹 / 近邻分数找回原 `stableId`
- 多个候选过于接近时，保守生成新的 `stableId`
- 同一轮同步里，禁止两个表复用同一个 `stableId`
- 旧 `runtimeKey` 样式向 `stableId` 样式迁移
- 相同内容双表的区分
- 邻近上下文锚点参与判定：
  - 标题路径
  - 前一个文本块
  - 后一个文本块
  - 前一个表格摘要
  - 后一个表格摘要

主要测试文件：

- `test/unit/table-identity-resolver.unit.test.ts`
- `test/unit/table-identity-store.unit.test.ts`
- `test/unit/table-identity-migration.unit.test.ts`
- `test/unit/table-context-anchor.unit.test.ts`
- `test/unit/table-fingerprint.unit.test.ts`

### 2. 编辑模式（Live Preview）

核心文件：

- `src/modes/live-preview-utils.ts`
- `src/core/table-controller.ts`

已覆盖场景：

- DOM 表格和 markdown table block 的匹配
- 原生 Live Preview 列交换会立即同步到编辑器事务，或在源码已同步时主动移出表格选中态，避免必须先失焦才能撤销
- 插件列移动和原生 Live Preview 列交换都会让列宽跟随列本身移动；源码回写可以等待稳定，避免表格重建时误吃历史旧身份
- 原生 Live Preview 列交换后会清理当前表格的 handle / dragging 选中态，确保下一次撤销进入编辑器历史
- 原生 Live Preview 列拖拽过程中，Obsidian 可能让 `th.textContent` 临时变成 `NotesNotes` / `PriorityPriority`；列签名必须使用可见表头文本，而不是直接信任 header cell 的 raw `textContent`
- 连续三次原生列交换再连续三次撤销时，列宽和列对齐状态都会跟随源码顺序回退
- 连续五次原生列交换后，不触发 blur，fake undo router 仍应把撤销路由给 editor，而不是被 native table selection 吞掉
- Playwright 浏览器 harness 会验证：native table selection 未清理时 `Meta+Z` 会被 table widget 吞掉；清理并聚焦 editor 后，未失焦 `Meta+Z` 会进入 editor undo
- 文档切换 `A → B → A` 后的解绑 / 重绑
- 在前面插入新表格，后面的旧表格样式不应错绑
- 删除旧表格后插入新表格，新表不应继承旧 `stableId`
- 剪切 / 粘贴移动表格后，样式应跟随原表
- 跨文档剪切后再粘回，样式不应泄漏到其他文档
- 相同内容双表在删前表 / 粘回后不应串绑

主要测试文件：

- `test/integration/live-preview.integration.test.ts`
- `test/integration/live-preview-controller.integration.test.ts`
- `test/unit/live-preview-utils.unit.test.ts`

### 3. 阅读模式（Preview）

核心文件：

- `src/modes/reading-mode.ts`
- `src/modes/reading-mode-utils.ts`
- `src/ui/table-sidebar.ts`
- `src/core/table-controller.ts`

已覆盖场景：

- 阅读模式表格索引与渲染顺序
- prestyle 预样式流程
- 阅读模式切换和回切后的重绑
- metadata 不完整时的 fallback 逻辑
- 阅读模式批量重绑时，同样会传递 `reservedStableIds`
- 阅读模式是 display-only：点击表格不会进入编辑选择态，也不会打开可编辑侧栏
- 命令入口在阅读模式下会提示切换到 Live Preview，而不是打开编辑控件
- 如果先在 Live Preview 选中表格，再切到 Reading Mode，侧栏会渲染为只读状态
- 即使旧侧栏控件在模式切换后仍触发，controller 写入口也会 no-op，避免修改之前的 Live Preview 选中表格
- 侧栏列宽输入框聚焦后，即使 Obsidian 将 active leaf 切到侧栏，也不能因侧栏刷新而移除当前输入框
- 侧栏列宽输入框编辑过程中不立即提交中间值，失焦或按 Enter 后才应用最终列宽
- 侧栏列宽输入框使用上下方向键步进时会立即提交列宽，保留实时反馈
- 侧栏列宽输入框按 Escape 会恢复到上一次提交值；按 Enter 只提交一次；连续编辑多列时不会串改其他列宽
- 列宽上下步进按钮默认隐藏，并只在 coarse pointer 设备上显示
- 中窄侧栏下，列宽 input 和右侧控件保持同排且整组靠右，input 通过 `minmax(72px, 96px)` 限制长度；桌面端只为两个可见对齐按钮预留列
- 最窄侧栏下，列宽 input 和右侧控件保持同排，input 通过 `minmax(72px, 1fr)` 收缩
- 窄侧栏下，普通 toggle 设置保持标题左、控件右，标题最多两行；列宽行和 slider 不套用该内联规则
- iPad / 移动端侧栏下，普通设置项保持轻量卡片边界，不依赖宿主主题的默认分隔线
- Reading Mode 的 metadata `lineStart` 可能比 Live Preview 偏移 1 行左右；重绑时会优先寻找同文件、同表格索引、同列数、行号接近的现有 Live Preview `stableId`
- 相邻两张同列数表格同时存在时，行号偏移匹配不能串到邻表；真实回归用例会调整第二张 Live Preview 表，并确认只有第二张 Reading Mode 表同步变化
- 样式更新调试日志会记录 `bindings.total` / `bindings.reading` / `bindings.livePreview`，用于判断 Reading Mode 是否已经和 Live Preview 共享同一 `stableId`

主要测试文件：

- `test/unit/reading-mode.unit.test.ts`
- `test/integration/reading-mode.integration.test.ts`
- `test/integration/table-controller.integration.test.ts`

### 4. Controller / Store

核心文件：

- `src/core/table-controller.ts`
- `src/core/table-style-store.ts`
- `src/core/table-binding-store.ts`

已覆盖场景：

- `createTableSelection` 基础行为
- 绑定 / 解绑流程
- 多视图下选中态交接
- 文件切换时清理激活态与原生高亮
- 样式状态读写与默认值归一化
- 旧数据与稳定存储共存时，以 `tableStylesById` 为准
- DOM 列签名从 header 可见文本提取身份，避免 Live Preview 原生拖拽复制出来的隐藏 / 临时 header 文本影响列顺序判断

主要测试文件：

- `test/integration/table-controller.integration.test.ts`
- `test/unit/table-style-store.unit.test.ts`
- `test/unit/table-binding-store.unit.test.ts`
- `test/unit/table-controller-utils.unit.test.ts`

### 5. Markdown 与基础工具

核心文件：

- `src/markdown/markdown-table.ts`
- `src/markdown/markdown-table-math.ts`
- `src/rendering/table-math-normalizer.ts`
- `src/shared/i18n.ts`

已覆盖场景：

- markdown table block 识别
- 指定行号找到对应 table block
- 表格列移动相关基础能力
- 根据 DOM 检测到的列顺序 remap 重写 markdown table
- markdown table column signatures 会兼容 escaped pipe / code span 的渲染文本
- 表格列移动通过编辑器事务写回源码，确保移动后立刻可以撤销
- 插件列移动和 Obsidian 原生列交换都会让已保存列宽跟随列本身重排
- 表格公式中的 `\\ -> \cr`
- 表格公式中的 `<br>` / `&lt;br&gt;` 清理
- 多行表格块公式压成单行
- 同一文件里仅改写表格内公式，不误伤正文公式
- 无活动编辑器时通过 `vault.modify(...)` 写回规范化后的源码
- i18n 基础行为

主要测试文件：

- `test/unit/markdown-table.unit.test.ts`
- `test/unit/markdown-table-math.unit.test.ts`
- `test/unit/table-math-normalizer.unit.test.ts`
- `test/integration/table-controller.integration.test.ts`
- `test/unit/i18n.unit.test.ts`

### 6. 公式列宽与对齐

核心文件：

- `src/styles/column-widths.ts`
- `src/styles/table-style.ts`
- `styles.css`
- `src/core/table-style-store.ts`
- `src/core/table-controller.ts`

已覆盖场景：

- MathJax 渲染宽度优先于 TeX 源码长度
- 公式列 reset 多次后宽度稳定
- 空单元格首次输入公式后，自动列宽可以跟随渲染结果刷新
- 自动列宽刷新只扩宽，不收窄，避免拖拽重排时过渡 DOM 让宽表短暂变窄
- 用户手动列宽不会被公式渲染后的自动重测覆盖
- Live Preview 临时选中 / handle class 不会污染自动列宽刷新
- Live Preview 小表进入 CodeMirror 编辑态时，header 两格和 body 两个空格的临时 `.cm-active.cm-line` 都不会污染自动列宽刷新
- 表格列水平对齐时，公式整体盒子跟随左 / 中 / 右移动
- 表格列水平对齐时，MathJax 内部 `mjx-mtd` 的对齐不被插件覆盖
- CSS 不允许恢复 `td[data-beautiful-horizontal-align] *` 这种全后代强制对齐规则

主要测试文件：

- `test/unit/table-style.unit.test.ts`
- `test/integration/table-controller.integration.test.ts`

### 6.1 响应式图片列宽

核心文件：

- `src/styles/fixed-content-metrics.ts`
- `src/styles/column-widths.ts`
- `test/e2e/beautiful-table-layout.spec.ts`

已覆盖场景：

- 有显式 `width` attribute 或 inline `style.width` / `style.minWidth` 的图片、视频等媒体会作为 fixed content demand。
- 没有显式宽度的响应式图片不会读取当前 `getBoundingClientRect().width`，避免 reset 形成“当前列越宽 → 图片越宽 → 下一次 reset 又越宽”的反馈循环。
- 没有显式宽度的响应式图片会获得稳定 soft width hint，目前是 `180px`；该 hint 只进入 preferred / desired width，不进入 minimum width。
- `A1 | B1(响应式图片) | 空列` 这类表格 reset 后，图片列不会只按 `B1` 算得过窄，也不会连续 reset 越点越宽。
- 点击图片链接进入 Live Preview 单元格编辑态时，列宽不会因为 Markdown 图片链接源码或图片当前渲染宽度逐步撑大。
- Playwright 真实浏览器回归会注入实际列宽算法，使用 `data:image/svg+xml` 大图，执行 reset、应用 `colgroup`，再二次 reset，确认图片列宽稳定且保留基本预览宽度。

主要测试文件：

- `test/unit/fixed-content-metrics.unit.test.ts`
- `test/unit/table-style.unit.test.ts`
- `test/integration/table-controller.integration.test.ts`
- `test/e2e/beautiful-table-layout.spec.ts`

### 7. 宽表横向滚动

核心文件：

- `src/styles/table-style.ts`
- `styles.css`

已覆盖场景：

- 样式化表格会被包进 `.beautiful-table-scroll-container`
- 清理样式时会移除滚动容器并恢复原始 DOM 层级
- 短表不会启用 `is-beautiful-table-scrollable`，也不会锁定容器宽度
- 宽表超出可视区域时才启用横向滚动
- 宽表变回短表时，会移除滚动 class 和锁定宽度
- 阅读模式优先使用 `.markdown-preview-sizer` 的宽度作为滚动可视宽度
- 编辑模式会在 `.cm-content`、`.markdown-rendered`、`table-wrapper` 父层等候选里取最窄有效宽度，避免开启限制行宽时被更宽的 `.cm-content` 误导
- 即使表格本体宽度未超过可视宽度，只要 Live Preview padding / margin 让 `.beautiful-table-scroll-container.scrollWidth > clientWidth`，也必须启用横向滚动，避免右边框被吃掉
- CSS 默认 `overflow-x: hidden`，仅滚动态切到 `overflow-x: auto`
- 滚动态会显式设置 `overflow-y: hidden`，避免 iPad / 触屏设备在斜向拖动宽表时把滚动容器的 y 轴也当成可滚并产生回弹
- 滚动容器保留 2px 内边距，避免 Live Preview 表格选中高亮被 `overflow` 裁掉
- 编辑模式下滚动容器接管上下和左侧留白，避免列 / 行 handle 被内层 `table-wrapper` 裁掉
- Live Preview 下滚动容器包住 `table-wrapper`，不插入 `table-wrapper` 和 `table` 中间，避免原生拖拽目标边框错位
- `styles.css` 保持按主题 token、原生表格、表格壳、滚动容器、模式适配、单元格、表格状态、侧栏、renderer fallback 分区
- renderer fallback 保留不依赖 `.markdown-rendered` / `.cm-table-widget` 的基础样式契约
- compact、header、border edge、Live Preview active shadow 和圆角由通用状态规则覆盖 scoped 表格与 renderer fallback 表格，避免 fallback 末尾重复定义

主要测试文件：

- `test/unit/table-style.unit.test.ts`

真实调试指标示例：

- `scrollable: false`
- `overflowX: "hidden"`
- `scClientWidth: 700`
- `scScrollWidth: 720`
- `scRect: 699.993...`
- `tableRect: 692.184...`
- `tableStyleWidth: "691px"`
- `clippedPx: 4.19...`

这类数据说明问题不是“表格本体比容器宽”，而是 Live Preview 的 padding / margin 让滚动容器真实内容宽度超过可视宽度。回归测试应覆盖 `scrollWidth > clientWidth` 但 `table.style.width < clientWidth` 的情况。

额外的移动端结论：

- 原先 CSS 写成 `overflow-x: auto` + `overflow-y: visible` 时，浏览器的实际计算结果可能仍是 `overflowY: "auto"`。
- 这样在 iPad 上横向拖动宽表时，斜向手势会让滚动容器短暂吃到纵向位移，再被系统弹性滚动拉回。
- 这轮修复选择最小改动：仅在 `.beautiful-table-scroll-container.is-beautiful-table-scrollable` 上显式加 `overflow-y: hidden`，先不引入 `touch-action: pan-x`，避免误伤从表格区域开始的正常页面纵向滚动。

### 8. Live Preview DOM 兼容契约

这组规则不是单纯的“视觉偏好”，而是为了兼容 Obsidian 自己的表格编辑器 DOM。

Live Preview 中，Obsidian 会生成类似下面的结构：

```html
<div class="cm-embed-block cm-table-widget markdown-rendered">
  <div class="table-wrapper">
    <table>...</table>
  </div>
</div>
```

这里有两个关键点：

- `.table-wrapper` 必须继续直接包住 `table`
- 插件自己的 `.beautiful-table-scroll-container` 不能插入 `.table-wrapper` 和 `table` 中间

正确结构是：

```html
<div class="cm-embed-block cm-table-widget markdown-rendered">
  <div class="beautiful-table-scroll-container">
    <div class="table-wrapper">
      <table class="beautiful-table-native">...</table>
    </div>
  </div>
</div>
```

不要改成：

```html
<div class="cm-embed-block cm-table-widget markdown-rendered">
  <div class="table-wrapper">
    <div class="beautiful-table-scroll-container">
      <table class="beautiful-table-native">...</table>
    </div>
  </div>
</div>
```

错误结构会导致 Obsidian 原生行 / 列拖拽目标边框按旧坐标层计算，出现紫色目标边框与真实目标列或目标行错位。

同时，handle 单元格 padding 也要保持 Obsidian 兼容分层：

- `th.mod-active-row-handle` / `th.mod-active-col-handle` 保持 `padding: 0`
- 内层 `.table-cell-wrapper` 承担实际内容 padding
- 紧凑模式只改 `.table-cell-wrapper` 的 padding

这样可以同时满足三个目标：

- 原生列 / 行 handle 位置不偏
- 原生拖拽目标边框不偏
- 插件列宽测量不被临时 handle class 污染

## 测试文件逐项说明

这一节按“每个测试文件负责什么”来展开，适合后续补回归时快速定位落点。

### Integration

#### `test/integration/live-preview-controller.integration.test.ts`

这是当前最重要的一组 identity 回归测试，覆盖真实故障最多。

主要覆盖：

- 相同内容双表在同文档中的稳定区分
- 剪切 / 粘贴 / 删除 / 插入后的 `stableId` 保持
- 前面插入新表后，下游已有表格样式不应错绑
- 删除旧表后新表不应继承旧样式
- 跨文档切换时，旧文档样式不应泄漏到新文档
- note switch + stale widget 共存时，当前表格仍应重绑成功

适合放入这里的新测试：

- 更极端的同内容双表场景
- widget 重建时序相关问题
- 同文档大规模表格重排后的 identity 问题

#### `test/integration/live-preview.integration.test.ts`

这组更偏向 live preview 的整体同步流程，而不是单个 identity 打分细节。

主要覆盖：

- note switch 时的解绑 / 重绑
- stale position 被忽略
- 当前文档 tables 少于 widget 数量时，请求 retry

适合放入这里的新测试：

- sync 时机 / retry 时机问题
- resolvePosition 失败后的 fallback

#### `test/integration/reading-mode.integration.test.ts`

这组主要保护 reading mode 的绑定生命周期。

主要覆盖：

- 离开 preview mode 时解绑
- 回到 preview mode 时重绑
- rendered root 消失时，旧绑定被清理

适合放入这里的新测试：

- preview root 重建
- 多个 reading leaf 并存

#### `test/integration/table-controller.integration.test.ts`

这组是 controller 入口回归，覆盖范围最杂，但很接近真实行为。

主要覆盖：

- `createTableSelection` 与 stable style 初始化
- 多视图选中态交接
- 文件切换时清理激活态与原生选中态
- legacy style key → stable key 迁移
- 表格公式绑定时 DOM 规范化
- 表格公式源码回写
- 列移动源码回写会使用编辑器事务并把光标移出表格选中态，避免撤销被原生表格选中态吞掉
- 原生 Live Preview 拖拽污染 header `textContent` 时，仍能识别 `Notes` / `Priority` 的真实顺序并 remap 已保存列宽
- RNA 多列表连续五次原生交换后，不失焦直接 undo 的 fake routing 模型
- Playwright keydown harness 验证清理 native table selection 后，`Meta+Z` 路由到 editor；未清理时会被 table widget 消费
- 干净绑定流程不会输出调试日志噪声
- 无活动编辑器时 `vault.modify(...)`
- 无需改写时不写盘
- 绑定表格时自动触发公式源码规范化

适合放入这里的新测试：

- controller 层的“入口整合行为”
- 需要同时跨多个 store / binding / selection 断言的场景

### Unit

#### `test/unit/table-identity-resolver.unit.test.ts`

主要覆盖 resolver 的候选选择规则。

主要覆盖：

- 精确行命中复用原 `stableId`
- 表格移动后通过指纹回收原 `stableId`
- exact-line 记录指纹不再匹配时拒绝复用
- 多候选分差过近时保守新建
- `reservedStableIds` 禁止同轮复用
- context anchor 命中时优先正确候选
- live widget 已绑定时优先保留当前 `stableId`

#### `test/unit/table-identity-store.unit.test.ts`

主要覆盖 store 层的 identity record 写入与迁移规则。

主要覆盖：

- 创建 / 更新 identity record
- 弱指纹 fallback 命中时，不刷新记录
- legacy runtime styles 向 stable storage 迁移

#### `test/unit/table-identity-migration.unit.test.ts`

主要覆盖旧 runtime style 到 stable style 的迁移边界。

主要覆盖：

- 已有 stable style 时不覆盖
- 首个可用 runtime key 被采用
- 迁移后重复调用成为 no-op

#### `test/unit/table-context-anchor.unit.test.ts`

主要覆盖上下文锚点提取。

主要覆盖：

- heading path
- previous / next text block
- previous / next table summary

#### `test/unit/table-fingerprint.unit.test.ts`

主要覆盖 DOM table → fingerprint / descriptor 的构造。

主要覆盖：

- descriptor 归一化
- header / sample key 构造

#### `test/unit/live-preview-utils.unit.test.ts`

主要覆盖 live preview 同步的纯函数逻辑。

主要覆盖：

- widget container 作为 position target
- 非法 doc position 被丢弃
- DOM table 与 markdown block 的匹配
- 多个 DOM table 命中同一 block 时去重
- stale widget position 不应影响当前 block
- file switch 时清理旧 visible tables

#### `test/unit/reading-mode.unit.test.ts`

主要覆盖 reading mode 的工具函数与 rebinder 行为。

主要覆盖：

- processor 在 child `onload` 之前绑定表格
- rendered table order 识别
- rendered table prestyle
- 已 prestyled 表格跳过重复 prestyle
- preview 尚未激活时先观察 markdown view
- preview 回切后的重绑
- metadata 不足时 fallback 到 pending key
- duplicate rendered tables 下传递 `reservedStableIds`

#### `test/unit/table-binding-store.unit.test.ts`

主要覆盖 table element 与 binding 的生命周期管理。

主要覆盖：

- stale unbind 被忽略
- selection 与表格重建后的匹配
- 原生 widget / cell 选中态清理
- header 行列签名使用可见表头文本，而不是 raw `textContent`
- 两个被交换 header 都出现 `NotesNotes` / `PriorityPriority` 这类原生拖拽重复文本时，仍能检测真实列顺序变化
- 可见顺序没有变化时，原生拖拽重复文本不会误触发列顺序 remap

#### `test/unit/table-style-store.unit.test.ts`

主要覆盖 settings / stable style 存储归一化。

主要覆盖：

- mixed legacy + stable settings 载入
- `tableStylesById` 优先于 legacy `tableStyles`
- 公式优化设置默认开启，并可从持久化数据载入为关闭
- 自动列宽只扩宽不收窄
- 列顺序 remap 后锁住自动扩宽，直到 reset 重新建立自动测量基线

#### `test/unit/table-style.unit.test.ts`

主要覆盖样式数据归一化与 DOM style 应用。

主要覆盖：

- 列宽归一化
- 宽度输入值的读写
- partial style 与默认值合并
- active table DOM styles 的应用与清理
- 横向滚动容器的创建、清理与状态切换
- 阅读模式 / 编辑模式下宽表滚动容器的可视宽度测量
- 短表保持无滚动感，宽表才启用可滚动状态
- Live Preview 下滚动容器必须包住 `.table-wrapper`，不能插入 `.table-wrapper` 和 `table` 中间
- 列宽测量会忽略 Obsidian 临时选中 / handle class
- 小表不会因为可用视口较宽而被拉满
- Staff 这类多列表格的自动列宽总宽不会超过可用宽度
- 极端相邻列宽会被平滑，避免单列过度吞掉空间
- active handle 单元格保持 Obsidian 兼容的 `th` / `.table-cell-wrapper` padding 分层，避免拖拽目标边框错位
- `styles.css` 的关键分区顺序不被后续重构打散

#### `test/unit/column-width-resolver.unit.test.ts`

主要覆盖列宽 resolver 的纯函数契约。

主要覆盖：

- 小表在宽容器中仍保持内容驱动宽度
- 可用宽度不足时按权重分配，且不超过容器宽度
- 极端相邻列宽会被平滑，同时保持总宽稳定

#### `test/unit/cell-text-metrics.unit.test.ts`

主要覆盖列宽测量前的纯文本规则。

主要覆盖：

- 空白字符归一化
- CJK 宽字符视觉长度
- 数字、日期、URL、路径类文本识别
- prose / CJK / path-like 文本的 atomic segment 拆分
- wrap-friendly length 介于最长原子段和完整文本之间

#### `test/unit/table-controller-utils.unit.test.ts`

主要覆盖 controller 辅助函数。

主要覆盖：

- duplicate column signature 的顺序映射
- 列数组 remap / move
- column label 归一化比较

#### `test/unit/markdown-table.unit.test.ts`

主要覆盖 markdown table 基础解析。

主要覆盖：

- table block 检测
- block column count
- 列移动时保留 escaped pipe / code span
- 列 remap 可以重写整张 markdown table
- column signatures 会归一化 escaped pipe / code span
- CRLF 保留

#### `test/unit/markdown-table-math.unit.test.ts`

主要覆盖表格公式源码规范化。

主要覆盖：

- 只改写表格中的公式
- code span 跳过
- `<br>` / `&lt;br&gt;` 清理
- `\\[6pt] -> \cr[6pt]`
- CRLF 保留
- 多行块公式压单行
- 同文件里正文公式不被误伤

#### `test/unit/table-math-normalizer.unit.test.ts`

主要覆盖表格公式的字符串 / DOM 层规范化。

主要覆盖：

- `aligned / gather / align / array / cases / pmatrix`
- 连续 `\\`
- inline / block math
- mixed text + math / multiple segments
- unclosed math 的保守处理
- DOM 中 `<br>` 断裂公式修补
- `.math` wrapper 在 MathJax typeset 前修补

#### `test/unit/i18n.unit.test.ts`

主要覆盖翻译模板插值。

主要覆盖：

- interpolation
- 无变量时原样输出

## 当前覆盖强项

目前最强的覆盖区域有三块：

### 1. 同文档 identity 回归

这一块已经覆盖了很多真实故障：

- 前插新表
- 删除后插入
- 剪切 / 粘贴移动
- 同内容双表
- stale widget 共存

### 2. 阅读 / 编辑模式切换

已经覆盖：

- live preview note switch
- reading mode 回切
- preview root 消失
- visible table 清理

### 3. 表格公式规范化

已经覆盖：

- DOM 修补
- Markdown 源码回写
- 活动编辑器路径
- `vault.modify(...)` 路径
- `<br>` / `&lt;br&gt;` / `\\` / 多行块公式

## 当前弱覆盖 / 未覆盖区域

下面这些区域还不是完全空白，但相对弱一些：

### 1. Sidebar / UI 交互

目前测试更多偏 controller / store，较少直接覆盖：

- sidebar 具体渲染
- 设置项 UI 交互
- 用户在侧边栏里连续修改多项样式的交互链路

### 2. 列宽测量的真实布局行为

`src/styles/column-widths.ts` 已经有 resolver 级别的紧凑表、多列宽表和相邻比例守护测试，`test/e2e/beautiful-table-layout.spec.ts` 也开始覆盖真实 Chromium 下的 `innerText` / `textContent` 差异、`colgroup` 宽度、宽表横向滚动、Live Preview handle padding、窄列中普通文本换行与固定 inline 内容溢出的差异、Live Preview 单元格编辑态嵌套 CodeMirror 的长 token 换行，以及响应式图片 reset 后的真实浏览器列宽稳定性。JSDOM 仍不能完全模拟真实浏览器布局，后续更适合继续补：

- 不同容器宽度下的测量稳定性
- 首列跳变 / 重算时机
- 不同字符集宽度差异
- 图片加载中 / 加载失败 / 多图片同列时的真实浏览器 reset 稳定性

### 3. 数学公式更极端环境

当前已覆盖常见环境，但仍可继续补：

- `bmatrix / Bmatrix / matrix / smallmatrix`
- 更复杂的嵌套环境
- 同一个 cell 里多个 block math 段

### 4. 多 leaf 并存

当前已经覆盖多视图 handoff 的一部分，但还可以更系统：

- 同文件多 leaf 同时打开
- 一个 leaf source，一个 leaf preview
- 多 leaf 并存下的 selection / binding 同步

## 后续补测试建议

如果要继续补，我建议按下面优先级：

1. **列宽与布局回归**
2. **sidebar / 设置 UI 行为**
3. **多 leaf 并存**
4. **更极端的 math 环境**
5. **更大规模表格重排的 identity 回归**

当前 sidebar 列宽输入已覆盖：

- 输入框聚焦后，active leaf 切到侧栏时不会重建并移除当前 input。
- 手动输入数字时不会提交中间值，失焦后才应用最终值。
- ArrowUp / ArrowDown 步进会立即提交，保留实时宽度反馈。
- Escape 回退到上一次提交值。
- Enter 提交后不会因 blur 重复提交。
- 多列输入框连续编辑时，未提交 / 已提交状态不会串到其他列。
- CSS 契约保护列宽 step buttons 默认隐藏、coarse pointer 显示。
- CSS 契约保护中窄侧栏下列宽 input 与控件同排、整组靠右，并限制 input 不过长；桌面端隐藏的步进按钮不占列。
- CSS 契约保护最窄侧栏下列宽 input 与控件同排，并避免恢复成 `grid-column: 1 / -1`。
- CSS 契约保护窄侧栏普通 toggle 设置内联显示，并允许标题最多两行。
- 浏览器回归保护移动端 sidebar 普通设置项保持非透明背景、1px 边框、圆角和轻阴影，不会和白色背景融为一体。

后续如果继续加强 sidebar 输入测试，可以补：

- 鼠标点击 input 原生 stepper 的真实浏览器行为。
- 真实 Obsidian 环境下，输入法组合输入和数字框提交时机是否冲突。

## 关键流程整理

## 本轮核心问题记录：iPad 侧栏卡片边界缺失

真实现象：

- 在 iPad 上打开 table style sidebar 时，普通开关项的白色背景几乎看不见，和侧栏背景直接融为一体。
- 视觉上像是没有卡片背景、没有边框，层次只剩文字和开关本身。

调试关键点：

- 原来的普通 `.beautiful-table-sidebar .setting-item` 只有 `padding-block`，没有显式背景、边框、圆角或阴影。
- 桌面端看起来问题不明显，主要依赖 Obsidian 宿主主题自身的分隔线和层次。
- 在 iPad / 移动端视口里，这种宿主默认层次更淡，导致普通设置项计算样式接近“透明 + 无边框 + 无阴影”。
- 列配置项之所以还能看出层次，是因为 `is-column-active`、`is-header-column`、`is-column-drop-target` 这些状态本来就有自己的背景和边框感。

修复原则：

- 普通 sidebar 设置项不能完全依赖宿主主题提供视觉分隔，插件自己要给出轻量 card 样式。
- 这个 card 样式要足够克制：非透明背景、1px 边框、圆角、微弱阴影即可，避免桌面端显得过重。
- 普通设置项的层次必须低于列配置项的 active / header / drop-target 状态，不能把“普通卡片”做得比“特殊状态”更抢眼。

回归测试：

- `test/unit/table-style.unit.test.ts` 保护普通 sidebar 设置项存在背景、边框、圆角和内边距的 CSS 契约。
- `test/e2e/beautiful-table-layout.spec.ts` 在移动端视口下检查 sidebar 普通设置项不再是透明无边框状态。

## 本轮核心问题记录：响应式图片列宽 reset feedback

真实现象：

- 表格里插入没有显式宽度的大图后，连续 reset 会让图片列越点越宽。
- 修复反馈循环后，如果完全忽略图片宽度，`A1 | B1(图片) | 空列` 这类表格又会只按短表头 `B1` 计算，图片列可能收缩到约 `77px`，视觉上过窄。
- 点击图片链接进入 Live Preview 单元格编辑态时，图片列也可能从小逐步撑大。

调试关键点：

- 响应式图片常见样式是 `max-width: 100%`，当前渲染宽度依赖列宽。
- 如果列宽测量读取 `getBoundingClientRect().width`，就会把“当前列宽造成的图片宽度”误认为图片自身需求，形成正反馈。
- `naturalWidth` 也不适合作为默认列宽：大图原始尺寸可能几千像素，而且加载前后状态不同。
- 有显式 `width` attribute 或 inline `style.width` / `style.minWidth` 的媒体可以视为作者明确需求，应继续作为 fixed content demand。
- 没有显式宽度的响应式媒体需要一个稳定 soft width hint，既保留预览空间，又不把列宽锁死。

修复原则：

- 普通媒体 fixed content 只读取显式宽度，不读取当前 rendered width。
- 响应式媒体得到 `180px` soft width hint。
- soft width hint 只进入 preferred / desired width，不进入 minimum width，窄屏或多列表格仍可压缩。
- MathJax 测量仍保留自己的 rendered fallback，因为公式和响应式图片的布局反馈性质不同。

回归测试：

- `test/unit/fixed-content-metrics.unit.test.ts` 覆盖显式媒体宽度、响应式媒体忽略 rendered width、响应式媒体 soft width hint。
- `test/unit/table-style.unit.test.ts` 覆盖 `A1 | B1(图片) | 空列` reset 二次稳定，并断言图片列保留基本预览宽度。
- `test/integration/table-controller.integration.test.ts` 覆盖 Live Preview 图片链接编辑态不会逐步扩宽图片列。
- `test/e2e/beautiful-table-layout.spec.ts` 在真实 Chromium 中注入列宽算法，用 `data:image/svg+xml` 大图执行 reset、应用 `colgroup`、再 reset，确认结果稳定且图片列不会过窄。

## 本轮核心问题记录：窄列长文本换行与单元格编辑态

真实现象：

- 缩小列宽后，空格文本和中文会自然换行。
- 长英文 token、下划线 token、URL、MathJax-like inline-block 一开始会直接顶出格子。
- 给普通单元格加 `overflow-wrap: anywhere` 后，显示态长英文 / 下划线 token 已能换行。
- 但点击进入 Live Preview 单元格编辑态后，长 token 又会回到单行，部分内容看不到。

调试关键点：

- 显示态里 `.table-cell-wrapper` 已经是 `overflowWrap: anywhere`，且内容 wrapper `clipped: false`，说明普通显示层修复有效。
- 坏态日志中真正的问题节点是 `.table-cell-wrapper .cm-scroller`：宽度约 `64px`，但 `scrollWidth` 约 `250px`，`overflowX: auto`，导致嵌套编辑器内部横向裁切。
- Live Preview 单元格编辑态会在 `.table-cell-wrapper` 内再嵌一套 CodeMirror 结构：`.cm-editor > .cm-scroller > .cm-content > .cm-line`。
- 主编辑器 `.cm-content.cm-lineWrapping` 本身不是问题；不要把全局 CodeMirror 换行规则当作表格单元格编辑态规则。

修复原则：

- 普通表格单元格和 `.table-cell-wrapper` 使用 `overflow-wrap: anywhere`、`word-break: normal`。
- 仅在 `.cm-table-widget table.beautiful-table-native .table-cell-wrapper` 这个窄作用域内覆盖嵌套 CodeMirror 节点。
- 对 `.cm-editor` / `.cm-scroller` / `.cm-content` / `.cm-line` 设置 `min-width: 0`、`max-width: 100%`、`overflow-wrap: anywhere`。
- 对单元格内 `.cm-scroller` 设置 `overflow-x: hidden`，避免编辑态横向滚动裁切长 token。
- 保留 MathJax-like inline-block 等固定内容的自身溢出行为，避免强行破坏公式排版。

回归测试：

- `test/e2e/beautiful-table-layout.spec.ts` 覆盖普通窄列文本换行：空格文本、中文、长英文 token、下划线 token 不溢出；MathJax-like inline-block 仍允许溢出。
- `test/e2e/beautiful-table-layout.spec.ts` 覆盖 Live Preview 单元格编辑态嵌套 CodeMirror：长英文 token 在 `.cm-scroller` 内不再横向裁切。
- `test/unit/table-style.unit.test.ts` 保护 CSS 契约，避免删除普通单元格和嵌套编辑器的换行规则。

## 本轮核心问题记录：Live Preview 原生拖拽污染 header 文本

真实现象：

- 用户在 Obsidian Live Preview 中用原生 table handle 拖拽交换 `Notes` / `Priority`
- debug 日志里 `sourceSignatures` 已经是干净的新顺序，但 `domSignatures` 出现 `NotesNotes` / `PriorityPriority`
- 因为旧逻辑直接读取 header cell 的 raw `textContent`，DOM 签名和源码签名无法正确匹配
- 最终 `columnOrderChange` 可能为 `null`，保存的列宽没有跟随列本身移动

修复原则：

- header 行的列身份必须来自“用户可见的表头文本”
- 不要把 Live Preview 原生拖拽时插入的隐藏 / 临时 header 文本当成真实内容
- body 行仍然可以用正常 `textContent` 参与签名，避免只靠表头造成歧义
- 测试必须同时覆盖“污染下的真实交换”和“只有污染但可见顺序未变”，避免一边修好、一边误判

核心代码：

- `src/core/table-binding-store.ts`

核心测试：

- `test/unit/table-binding-store.unit.test.ts`
- `test/integration/table-controller.integration.test.ts`
- `test/e2e/beautiful-table-layout.spec.ts`

## 本轮手动验证记录：不失焦直接 Cmd+Z

真实现象：

- 用户在 Obsidian Live Preview 中连续原生交换 RNA 表格列后，没有点击正文，也没有主动 blur 表格
- 第一次 `Cmd+Z` 成功撤销最近一次列交换
- debug 日志在 `===BEFORE UNDO===` 与 `===AFTER UNDO===` 标记之间出现 `bind:column-order-change`
- 同一轮日志出现 `native-commit:source-already-matches`，说明 Obsidian / CodeMirror 已经先把 markdown 源码撤回，插件只是重新绑定并识别源码与 DOM 的新顺序
- 随后出现 `style-remap:apply` / `style-remap:applied`，保存列宽按撤销后的列顺序重新映射
- 最终 `bind:end` 的 `result` 是 `column-order-changed`，`renderedWidths` 与 `savedWidths` 对齐，说明源码顺序、DOM 顺序、列宽状态已经回到同一套顺序

健康路径：

1. `Cmd+Z`
2. CodeMirror / Obsidian undo 先更新 markdown source
3. Live Preview DOM 重建或重排
4. 插件 bind 检测到 `domSignatures` / `sourceSignatures` 相对于 `committedSignatures` 的列顺序变化
5. `native-commit:source-already-matches` 表示无需再次写源码
6. `style-remap:applied` 把列宽移动到撤销后的列
7. `bind:end result:"column-order-changed"` 完成状态收敛

这次日志的关键结论：

- “不点击正文、不失焦，第一次 Cmd+Z 失效”的问题在当前构建中没有复现
- 成功撤销时不一定会出现源码写入；`native-commit:source-already-matches` 是好信号，不是失败
- 判断是否健康时，不要只看 `style-remap:unchanged` 的噪声；要看 undo 后是否有新的 `bind:column-order-change`、`native-commit:source-already-matches`、`style-remap:applied`、`bind:end`
- 如果 undo 后只有持续的 `style-remap:unchanged`，但没有 `bind:column-order-change`，更像是快捷键没有进入 editor undo，或 Live Preview 没有触发源码 / DOM 顺序变化

下次如果再次怀疑撤销路径，优先采集这段最小日志：

```js
console.log("===BEFORE UNDO===")
// 按一次 Cmd+Z，不点击正文，不切换焦点
console.log("===AFTER UNDO===")
```

采集后重点比较：

- `sourceSignatures` 是否在 undo 后回退
- `domSignatures` 是否跟着回退
- `committedSignatures` 是否仍停留在 undo 前
- 是否出现 `columnOrderChange.newToOldColumnIndexes`
- `savedWidths` 是否在 `style-remap:applied` 后按同一映射移动
- `bind:end` 的 `result` 是否为 `column-order-changed`

## 流程 1：编辑模式表格绑定

入口：

- `src/modes/live-preview-utils.ts`

主流程：

1. 从当前文档 `doc` 里解析全部 markdown table block
2. 根据 DOM 中的 live preview table 元素位置，匹配到对应 block
3. 为每个 table 构造 `CreateTableSelectionOptions`
4. 提取上下文锚点 `contextAnchor`
5. 调用 `controller.createTableSelection(...)`
6. `table-controller` 内部：
   - 生成 `runtimeKey`
   - 构造 `TableIdentityDescriptor`
   - 通过 resolver 解析 `stableId`
   - 必要时执行旧样式迁移
7. 调用 `bindTableElement(...)`
8. 把样式真正应用到 DOM

这里最关键的保护点有两个：

- `reservedStableIds`：防止同一轮里两个表拿到同一个 `stableId`
- `contextAnchor`：当两个表内容非常接近时，辅助 resolver 判断“到底是哪一个”

## 流程 2：阅读模式预样式 + 重绑

入口：

- `src/modes/reading-mode.ts`
- `src/modes/reading-mode-utils.ts`

主流程：

1. 找到当前 preview root 内的所有渲染表格
2. 先执行 prestyle，让用户尽量看不到原生样式闪动
3. 再执行真正的 bind
4. 如果切换文件 / 切换模式，则解绑旧表并重绑当前表

这里与编辑模式的共同点：

- 最终都走 `createTableSelection`
- 都会进入同一套 identity 解析逻辑

这里与编辑模式的差异：

- Reading Mode 是 display-only，只绑定展示态，不参与可编辑选中态。
- Obsidian preview metadata 可能让 `lineStart` 比 Live Preview 偏移 1 行左右，因此 prestyle / bind 会先询问运行时绑定表：同文件、同 `tableIndex`、同 `columnCount`、小范围行号偏移内是否已有 Live Preview `stableId`。
- 如果找到可信的已有 Live Preview `stableId`，Reading Mode 优先复用它，让 Live Preview 调整列宽后能同步到 Reading Mode。
- 为避免真实文档里相邻同列数表格串绑，回归用例覆盖了“两张相邻 5 列表、Reading Mode 行号整体偏移、只调整第二张表”的场景。

## 流程 3：Identity 解析

入口：

- `src/identity/table-identity-resolver.ts`

当前 resolver 的思路：

1. 先筛掉其他文件的记录
2. 再筛掉本轮已占用的 `stableId`
3. 给每个候选记录打分
4. 分数组成：
   - 行距离分
   - 表索引距离分
   - 结构分（列数 / 行数 / header）
   - 表头文本分
   - 示例行分
   - 邻近上下文锚点分
5. 如果最佳候选足够强，且领先第二名足够明显，则复用该 `stableId`
6. 否则保守创建新的 `stableId`

当前关键原则：

- **宁可保守新建，也不要错绑旧样式**

## 流程 4：上下文锚点提取

入口：

- `src/identity/table-context-anchor.ts`

当前提取内容：

- `headingKey`：表格前最近的标题路径
- `previousTextKey`：表格前最近的连续文本块
- `nextTextKey`：表格后最近的连续文本块
- `previousTableKey`：前一个表格的表头 + 第一行摘要
- `nextTableKey`：后一个表格的表头 + 第一行摘要

当前用途：

- 不单独决定 identity
- 只在“基础相似度本来就够高”的前提下作为加分项
- 用于解决“同内容双表”这类强歧义场景

## 流程 5：ID 关键流程

这里的 “id” 实际上有三层：

- `runtimeKey`
- `stableId`
- DOM 上的临时绑定 key / 选中 key

### 5.1 `runtimeKey` 是什么

`runtimeKey` 是运行时定位某个表格的旧式 key，主要由这些信息构成：

- `filePath`
- `lineStart`
- `tableIndex`

它的特点：

- 生成简单
- 适合临时定位当前这一版文档里的表格
- 一旦表格在文档里前后移动，就可能变化

所以它现在主要用于：

- 兼容旧数据
- 临时定位
- DOM 绑定中的过渡字段

### 5.2 `stableId` 是什么

`stableId` 是现在真正的样式主键。

它的目标是：

- 表格在文档里移动后尽量不变
- 同一个表格的列宽 / 圆角 / 紧凑模式等样式跟着它走
- 不再直接依赖 `tableIndex`

当前样式主存储位置：

- `settings.tableStylesById`

也就是说：

- `runtimeKey` 只是辅助
- `stableId` 才是最终决定“这份样式属于谁”的主键

### 5.3 一个表格从出现到拿到 `stableId` 的流程

1. 编辑模式或阅读模式发现一个 DOM table
2. 先生成当前表格的 `runtimeKey`
3. 再根据 DOM 内容构造 `TableIdentityDescriptor`
4. descriptor 里包含：
   - 文件路径
   - 行号
   - 表索引
   - 列数 / 行数
   - header 文本
   - sample rows
   - `contextAnchor`
5. resolver 用 descriptor 去和历史记录比较
6. 如果找到足够可信的旧记录，则复用对应 `stableId`
7. 如果没有找到足够可信的候选，则创建新的 `stableId`
8. identity store 刷新或写入这条 identity record
9. style store 用 `stableId` 取出对应样式并应用到 DOM

### 5.4 `stableId` 是怎么判出来的

当前 resolver 不是只看一个字段，而是做一套综合打分。

基础分项：

- 行距离
- 表索引距离
- 结构是否一致
- header 是否一致
- sample rows 是否一致

增强分项：

- `headingKey`
- `previousTextKey`
- `nextTextKey`
- `previousTableKey`
- `nextTableKey`

保护规则：

- 同一轮同步里，已经被占用的 `stableId` 不能再次分配
- 如果多个候选太接近，则保守创建新的 `stableId`
- 只有基础相似度本来就足够高，锚点才会参与“帮助决策”

### 5.5 Identity record 是怎么更新的

当一个表格成功解析出 `stableId` 之后：

- 如果这条 `stableId` 已存在，则刷新：
  - `lastRuntimeKey`
  - `lastLineStart`
  - `lastTableIndex`
  - 指纹
  - `contextAnchor`
- 如果不存在，则创建新的 identity record

这样下次表格再移动时，resolver 就有历史可比对。

### 5.6 为什么还要保留 `runtimeKey`

因为现在仓库里仍然有两个现实需求：

1. 兼容旧版本已经存下来的样式数据
2. 在某些早期时刻，DOM 表格还不能完整构造 identity descriptor

所以当前策略是：

- 样式主存储：`stableId`
- 兼容 / 临时定位：`runtimeKey`

### 5.7 DOM 上看到的 key 是什么关系

你在 DOM 上能看到类似：

- `data-beautiful-table-key`

这个字段当前更接近“运行时绑定标识”或“兼容字段”，不等于最终样式主键。

真正决定样式归属的，仍然是内部解析出来的 `stableId`。

### 5.8 为什么会出现错绑问题

错绑通常来自下面几类情况：

- 只按 `tableIndex` 判断，前面插表后整体偏移
- 两个表内容太像，单靠指纹分不出来
- 删除一个表后又插入一个新表，误以为是旧表回来了
- 切文档 / 切模式时，旧的绑定没有及时清掉

当前这版的主要修复思路就是：

- 降低 `tableIndex` 的主导性
- 引入 `stableId`
- 增加 `reservedStableIds`
- 增加 `contextAnchor`
- 在歧义太大时宁可新建 id

## 最近重点修复过的故障类型

### 1. 切文档后样式丢失

现象：

- 某些文档第一次打开正常
- 切去另一个有表格的文档，再切回来，旧文档样式丢失

现在的保护：

- live preview 文件切换回归测试
- 文档切换时先解绑旧表，再绑定当前表

### 2. 在前面插入新表后，后面的旧表错绑 / reset

现象：

- 原有表格只是位置变化
- 但样式被重置或绑定到错误的表

现在的保护：

- prepend / delete / reinsert 回归测试
- `stableId` 不再只依赖 `tableIndex`

### 3. 同内容双表串绑

现象：

- 两个表内容完全一样
- 删除 / 移动 / 回粘后，样式可能串到另一个表

现在的保护：

- `reservedStableIds`
- `contextAnchor`
- “过于接近时宁可新建 id”的保守策略

## 还没有强覆盖的点

这些不是空白，但还不算“非常强”：

- 更接近真实 Obsidian 生命周期的半集成测试
- 真 UI 层交互测试（比如鼠标拖列宽）
- 阅读模式下“相同内容双表 + 更复杂搬位”的强回归
- 超大文档、多表格下的性能回归
- 真实 Obsidian 环境里的 E2E 测试（例如 Playwright）

## 后续补测试建议

建议优先级：

1. 阅读模式下的相同内容双表复杂搬位
2. 半集成测试骨架
3. UI 层交互测试
4. 性能回归测试

推荐新增用例方向：

- 已覆盖的真实回归基线：相邻同列数、不同内容、Reading Mode / Live Preview 行号偏移时，第二张表的样式同步不能串到第一张表。
- 同内容三表连续重排
- 同内容双表跨标题区移动
- 剪切一个表后，在中间插入两个新表再粘回
- 阅读模式下先 prestyle 再 bind 的重入测试
- 大文档 20+ 表格连续切换回归

## 常用命令

运行全量测试：

```bash
npm test
```

运行真实浏览器布局检查：

```bash
npm run test:e2e
```

运行 Vitest + Playwright：

```bash
npm run test:all
```

只跑 identity 相关：

```bash
npm test -- test/unit/table-identity-resolver.unit.test.ts test/unit/table-context-anchor.unit.test.ts
```

只跑 live preview 关键回归：

```bash
npm test -- test/integration/live-preview-controller.integration.test.ts
```

生产构建：

```bash
npm run build
```

同步到本地 Obsidian 插件目录后手测：

```bash
cp main.js manifest.json styles.css "<Vault>/.obsidian/plugins/beautiful-table/"
```
