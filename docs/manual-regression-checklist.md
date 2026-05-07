# Beautiful Table 手动回归清单

这份清单用于补足自动测试覆盖不到的真实 Obsidian 行为，尤其是 Live Preview 原生表格拖拽、撤销历史、DOM 重建和视觉边框对齐。

建议在发布前、改动 `src/core` / `src/styles` / `styles.css` 后，至少跑一遍核心清单。

## 准备

1. 执行自动测试：

   ```bash
   npm run test:all
   npm run build
   ```

2. 同步插件文件到测试 vault：

   ```bash
   cp main.js manifest.json styles.css "<Vault>/.obsidian/plugins/beautiful-table/"
   ```

3. 在 Obsidian 中 reload app 或重新启用插件。
4. 打开包含多张表格、宽表、公式表格和空单元格小表的测试文档。
5. 确认插件设置中的 debug logging 默认关闭；只有定位问题时才打开。

## 核心清单

### 1. Live Preview 原生列拖拽

- [ ] 用 Obsidian 原生 table handle 交换 `Notes` / `Priority`。
- [ ] 交换后 `Notes` 的宽列宽跟随 `Notes` 内容移动。
- [ ] 交换后 `Priority` 的窄列宽跟随 `Priority` 内容移动。
- [ ] 控制台没有持续刷普通 bind 日志。
- [ ] 切到 Reading Mode 后列顺序和列宽一致。
- [ ] 再切回 Live Preview 后列顺序和列宽仍一致。

### 2. 连续拖拽与撤销

- [ ] 连续交换同两列两次，列宽不会逐步漂移。
- [ ] 连续交换三次不同列，列宽仍跟随列本身。
- [ ] 连续按 undo，源码列顺序、DOM 顺序、列宽都同步回退。
- [ ] redo 后列宽再次跟随 redo 后的列顺序。
- [ ] undo / redo 后不需要额外失焦才能进入编辑器历史。
- [ ] 不点击正文、不失焦，连续交换 5 次后立刻按 undo，可以撤销最近一次列交换。

### 3. 宽表横向滚动

- [ ] 宽表只在需要时出现横向滚动。
- [ ] 开启限制行宽后，略微超出可视宽度的表格会出现横向滚动。
- [ ] 开启限制行宽后，表格最右边框完整可见，不被 Live Preview padding / margin 裁掉。
- [ ] 宽表滚动时 active table shadow 不被裁掉。
- [ ] 在 iPad / 触屏设备上横向拖动宽表时，斜向手势不会把容器一并往上拖再弹回。
- [ ] Live Preview 下 `.table-wrapper` 仍直接包住 `table`。
- [ ] 原生拖拽目标边框不偏移、不被 scroll container 截断。
- [ ] Reading Mode 下宽表滚动容器不产生额外上下空白。

### 4. 小表与空单元格

- [ ] `A1/B1 + 空行` 小表保持紧凑，不被拉满页面。
- [ ] 分别编辑 header 两格和 body 两个空单元格，列宽不跳。
- [ ] 点击行 / 列 handle 后，列宽不会因为 transient class 被刷新。

### 5. MathJax / 公式表格

- [ ] 空单元格输入公式，MathJax 渲染完成后列宽能自动扩宽。
- [ ] 对公式列连续 reset，多次结果稳定，不越点越宽。
- [ ] 左 / 中 / 右对齐公式列时，公式整体位置跟随列对齐。
- [ ] MathJax 内部矩阵 / 对齐结构没有被插件强制改坏。

### 6. 图片表格

- [ ] 对没有显式宽度的大图列连续 reset，多次结果稳定，不越点越宽。
- [ ] 对没有显式宽度的大图列 reset 后，图片列保留基本预览宽度，不会只按短表头算成很窄。
- [ ] 点击图片链接进入 Live Preview 单元格编辑态时，列宽不会因为 markdown 图片链接文本或图片响应式宽度逐步撑大。

### 7. 文档与表格身份

- [ ] `A → B → A` 切换文档后，原表样式不丢。
- [ ] 在表格前插入新表，后面的旧表样式不串。
- [ ] 删除旧表再插入新表，新表不继承旧表样式。
- [ ] 剪切 / 粘贴移动表格后，样式跟随原表。
- [ ] 两张相同内容表格并存时，删除 / 粘回不会串绑样式。
- [ ] 两张相邻、同列数但内容不同的表格并存时，在 Live Preview 调整第二张表列宽，切到 Reading Mode 后只有第二张表同步变化。
- [ ] 如果打开 debug logging，调整列宽后的 `style:update-column-width` / `style:adjust-column-width` 日志里应看到 `bindings.reading >= 1`，否则可能是 Reading Mode / Live Preview 身份拆分。

### 7. 阅读模式只读边界

- [ ] 在 Reading Mode 点击表格，不会选中表格，也不会打开可编辑侧栏。
- [ ] 在 Reading Mode 执行 **Open table style sidebar**，只提示切换到 Live Preview，不打开编辑控件。
- [ ] 先在 Live Preview 选中表格并打开侧栏，再切到 Reading Mode，侧栏刷新为只读提示。
- [ ] 切到 Reading Mode 后，即使旧侧栏控件仍残留或触发，也不会修改之前选中的 Live Preview 表格样式。
- [ ] 切回 Live Preview 后，重新点击表格可以正常编辑、reset 和调整列宽。

### 8. 侧栏列宽输入框

- [ ] 从编辑区直接第一次点击列宽输入框，输入框能保持聚焦，不需要点第二次。
- [ ] 将 `100` 手动改成 `80` 时，删除到临时值 `10` 的过程中，表格不会立即缩到 `10px`。
- [ ] 输入最终值后按 Enter 或点击别处失焦，表格应用最终列宽。
- [ ] 编辑过程中按 Escape，会恢复到上一次已提交值。
- [ ] 使用输入框的上下方向键步进时，表格宽度实时变化。
- [ ] 桌面鼠标 / 触控板环境下，列宽上下步进按钮默认隐藏；触屏环境下可显示辅助步进按钮。
- [ ] 中窄侧栏下，列宽输入框和右侧控件保持同一行，整组控件靠右对齐，输入框不会被拉得过长，列名标签仍有足够空间。
- [ ] 最窄侧栏下，列宽输入框和右侧控件保持同一行，输入框允许变窄但卡片不拆成两行。
- [ ] 窄侧栏下，普通开关项的标题和开关保持同一行，标题最多显示两行；列宽行和 slider 不被撑成异常高度。
- [ ] iPad / 移动端侧栏里，普通开关项保持可见卡片边界，不会和白色背景融为一体。
- [ ] 普通开关项的卡片层次比列宽配置项更轻，不会压过 active / header / drop-target 等特殊列状态。

## 建议记录

如果发现问题，优先记录：

- Obsidian 版本
- 操作模式：Live Preview 或 Reading Mode
- 表格源码片段
- 操作步骤
- debug logging 打开后的 `domSignatures` / `sourceSignatures` / `columnOrderChange`
- 排查 Reading Mode 不同步时，同时记录 Live Preview 和 Reading Mode 的 `stableId`、`key`、`lineStart`、`tableIndex`、`columnCount`、`bindings`
- 对 undo 问题，用 `console.log("===BEFORE UNDO===")` 和 `console.log("===AFTER UNDO===")` 包住一次 `Cmd+Z`，不要点击正文或切换焦点
- 成功路径通常应看到 `bind:column-order-change`、`native-commit:source-already-matches`、`style-remap:applied`、`bind:end result:"column-order-changed"`
- 失败前后的截图或录屏
