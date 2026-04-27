# Beautiful Table 表格公式规范化

本文档专门说明插件当前如何处理 **表格中的 LaTeX / MathJax 公式**，以及相关测试覆盖到了哪些场景。

目标只有一个：

- **优先保证表格渲染稳定，不出现 `<br>` 污染和样式错乱**

当前策略是保守的：

- **表格里的公式源码会被规范化为单行存储**
- **公式中的 TeX 换行 `\\` 会被转换为 `\cr`**
- **公式源码中的 `<br>` / `&lt;br&gt;` 会被移除**
- **表格列对齐只移动公式整体，不改写 MathJax 内部排版**
- **公式优化由插件设置控制，默认开启**

这意味着：

- 阅读模式更稳定
- Live Preview 更稳定
- 公式源码的“多行可读性”会下降

这是当前版本刻意做出的取舍。

## 当前兼容策略总览

表格公式目前有三条独立保护线：

1. **源码保护**：表格内公式保存为单行、`\cr`、无 `<br>` 的规范形态。
2. **渲染保护**：绑定表格时会修补 DOM 中已经出现的 `<br>` 或错误换行。
3. **样式保护**：列宽和水平对齐把公式当作一个整体盒子处理，不把对齐样式灌进 MathJax 内部节点。

这些行为由插件设置中的 **公式优化** 控制，默认开启。关闭后：

- 不再自动改写表格公式源码
- 不再在绑定表格时修补 DOM 中的公式换行
- 不再安排延迟公式修补

公式整体对齐的 CSS 仍会保留，因为它只避免列对齐污染 MathJax 内部排版。

## 为什么要这样做

在 Obsidian 的表格单元格里，数学公式一旦混入下面这些内容，就容易出问题：

- 公式内部真实换行
- Markdown / HTML 链路插入的 `<br>`
- 复杂环境中的 `\\`

表现通常是：

- 公式退出编辑后出现可见的 `<br>`
- 阅读模式和编辑模式渲染不一致
- 同一份源码在不同生命周期下结果不同

因此插件现在使用一套 **canonical source（规范存储态）**：

- 单行
- `\cr`
- 无 `<br>`

## 当前规范化规则

入口文件：

- `src/markdown/markdown-table-math.ts`
- `src/rendering/table-math-normalizer.ts`
- `src/core/table-controller.ts`

当前规则如下。

### 1. 只处理表格中的公式

插件只会改写 markdown table block 内的公式内容。

表格外的正文公式：

- 不自动改写
- 不自动压单行

这是为了尽量减少误伤。

### 2. `\\` 统一写成 `\cr`

例如：

- `$$\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}$$`

会被改成：

- `$$\\begin{aligned} a &= b \\cr c &= d \\end{aligned}$$`

带间距的写法也会保留：

- `\\\\[6pt]` → `\\cr[6pt]`

### 3. `<br>` / `&lt;br&gt;` 会被清理

例如：

- `$$<br>\\begin{aligned}<br>a &= b \\cr<br>c &= d<br>\\end{aligned}<br>$$`

会被改成：

- `$$\\begin{aligned} a &= b \\cr c &= d \\end{aligned}$$`

### 4. 多行块公式会被压成单行

例如表格里原本写成：

```md
| $$ 
\begin{aligned}
a &= b \\
c &= d
\end{aligned}
$$ | ok |
```

会被压成：

```md
| $$\begin{aligned} a &= b \cr c &= d \end{aligned}$$ | ok |
```

### 5. code span 不参与改写

例如：

- `` `$$a \\ b$$` ``

会保留原样。

## 公式列宽策略

表格列宽计算不会再把公式源码长度当成主要依据。

当前行为是：

- 优先测量 MathJax 渲染后的固有宽度
- 如果 MathJax 在 DOM 中暴露了 `min-width: ...em`，会把它作为公式真实宽度参考
- 如果无法得到固有宽度，才回退到渲染盒子的宽度
- 多次 reset 时应得到稳定宽度，不应越点越宽
- 空单元格第一次输入公式后，如果原列宽仍是自动列宽，公式渲染完成后可以自动刷新列宽

对应代码主要在：

- `src/styles/column-widths.ts`
- `src/core/table-style-store.ts`
- `src/core/table-controller.ts`

## 公式水平对齐策略

表格列的左 / 中 / 右对齐应该影响的是 **公式整体盒子**，而不是公式内部结构。

例如 MathJax 会生成类似结构：

```html
<span class="math math-block is-loaded">
  <mjx-container class="MathJax">
    <mjx-math>
      <mjx-mtable>
        <mjx-mtd style="text-align: right"></mjx-mtd>
      </mjx-mtable>
    </mjx-math>
  </mjx-container>
</span>
```

其中：

- `.math` 和 `mjx-container.MathJax` 可以跟随表格列整体左 / 中 / 右移动
- `mjx-mtd` 上的 `text-align` 是 MathJax 内部排版，不能被插件覆盖
- 不能再使用 `td[data-beautiful-horizontal-align] * { text-align: inherit }` 这类全后代规则

这样才能保证：

- 列设为居中时，公式整体居中
- `aligned` 里的等号对齐不被破坏
- `pmatrix / vmatrix / cases` 的内部列排版不被破坏

## 规范化何时触发

当前会在表格绑定时尝试触发源码规范化。

关键入口：

- `src/core/table-controller.ts:211`
- `src/core/table-controller.ts:512`

大致流程：

1. 表格进入 live preview / reading 绑定流程
2. controller 检查当前文件是否存在需要规范化的表格公式
3. 如果当前文件有活动源码编辑器，则走 `editor.replaceRange(...)`
4. 如果没有活动源码编辑器，则走 `vault.modify(...)`
5. 改写后，表格重新走已有渲染链路

## 当前测试覆盖

### 单元测试

文件：

- `test/unit/table-math-normalizer.unit.test.ts`
- `test/unit/markdown-table-math.unit.test.ts`

已覆盖：

- `aligned / gather / align / array / cases / pmatrix`
- 连续 `\\`
- `\\[6pt]`
- 行内公式和块级公式
- 多个公式片段混合
- code span 跳过
- 未闭合公式的保守处理
- DOM 中的 `<br>` 修补
- 表格源码中的 `<br>` / `&lt;br&gt;` 清理
- 多行块公式压成单行
- 同一文件中“表格外公式不应被改写”

### 集成测试

文件：

- `test/integration/table-controller.integration.test.ts`

已覆盖：

- 绑定表格时 DOM 公式修补
- 活动编辑器中的源码回写
- 带 `<br>` 的表格源码回写
- 多行块公式回写为单行
- 无活动编辑器时走 `vault.modify(...)`
- 不需要规范化时，不应发生写盘
- 绑定表格时会自动触发源码规范化

### 样式与列宽测试

文件：

- `test/unit/table-style.unit.test.ts`
- `test/integration/table-controller.integration.test.ts`

已覆盖：

- MathJax 渲染宽度优先于 TeX 源码长度
- 公式列 reset 多次后宽度稳定
- 空单元格首次输入公式后，自动列宽可以跟随渲染结果刷新
- 用户手动列宽不会被公式渲染后的自动重测覆盖
- 水平对齐不会强制覆盖 MathJax 内部 `mjx-mtd`
- CSS 不允许恢复全后代 `text-align: inherit` 规则

## 当前边界与限制

当前版本的目标不是“最佳公式编辑体验”，而是“最稳的表格显示”。

因此有这些限制：

- 表格中的复杂公式会被压成单行，源码可读性下降
- 插件暂时不提供“编辑时多行展开、保存时压回单行”的体验层
- 表格外的公式不做自动迁移
- 关闭公式优化后，插件不会主动修复表格内公式的 `<br>` 或 `\\` 问题

如果未来要继续优化，建议的下一步是：

- 做一个“编辑态多行展示 / 存储态单行”的投影层
- 或继续细化公式优化开关，把源码规范化、DOM 修补和列宽测量拆成更细粒度的选项
