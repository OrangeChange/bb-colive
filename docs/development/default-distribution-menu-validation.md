# 默认分发与设置菜单修复验收

2026-11-28。开放版默认 CSS 已与现有来源同步，设置分类菜单已恢复左对齐。两项均在最终隔离 EXE 中复验通过，正式入口没有切换。

## 开放版默认分发

仅同步 `src-tauri/style-distribution/blc-open/BLC 开放版默认/base.css`，内容与当前 `OPENLIVE_SOURCE_CSS` 完全一致。皮肤设置继续为 `none`，其他设置和内置主题文件不变。

分别以修复前分发内容、上一隔离交付包的默认 CSS 为基线，在实际隔离程序中与同步后的内置默认主题对照。共享列表和原来源页面均覆盖五个分区，抽取卡片及内部节点的文字、字体、配色、背景、内外边距、圆角、阴影、盒模型和尺寸。

两组基线对照均通过：计算样式一致，采样节点尺寸最大差异为 0px。默认主题的皮肤参数没有调整，不改变既有实际样式。截图及计算样式记录位于验收目录。

滚轮阅读、追加事件后保持阅读位置、分区宽高调整、弹幕及互动区隐藏恢复均通过。互动区仍保持一个原生分区隔离根。

## 设置分类菜单

`src/App.css` 中仅将菜单的 `left:auto; right:0` 改为 `left:0; right:auto`。保留最大内容宽度、滚动和视口尺寸限制。

| 视口 | 工作台宽度 | 分类 | 与触发器左边差 |
| --- | ---: | --- | ---: |
| 1400×1000 | 400px | 通用设置、语音与播报、关于 | 0px |
| 1100×800 | 376px | 通用设置、语音与播报、关于 | 0px |

原先约 25px 的左边差异消除。各项菜单均完整位于视口内，文字未截断，两侧没有被工作台裁剪或遮挡；分类选择和 Escape 关闭正常。

## 检查与隔离范围

默认分发完整性、两项设置菜单契约及类型检查通过。实际程序验收无页面未处理错误。

分发目录使用工作树独立副本；原目录联接保留为 `src-tauri/style-distribution.shared-link`。主仓库的默认 CSS 和设置菜单源码保持原样。

122 份内置 CSS 中仅开放版默认基础 CSS 同步，其余 121 份内容未变。三个正式渲染注册入口没有修改，未使用 computer use，未进行内存优化或内存采样。

本轮复验限定于受影响默认主题及设置菜单，没有重新扩展全主题矩阵。

## 隔离包与证据

隔离包：`.superpowers/laplace-workbench-package/bb-colive-default-css-menu-fixed-workbench.zip`。

实际程序：`.superpowers/laplace-workbench-package/bb-colive-1.4.0-portable/bb-colive-distribution-menu-fixed.exe`。标识继续为 `orange.bbcolive.laplace-workbench`。

与上一干净隔离包相比，交付内容只更新 EXE 和开放版默认 base.css，其余文件逐字节一致；没有打入当前验收数据目录。ZIP 内 EXE 与实际验收程序一致。

证据位于 `../local-history/acceptance/laplace-workbench/preview-cost/`：

- `distribution-menu-final/`：分发基线对照、滚动及分区操作、菜单测量和截图、交付核对。
- `distribution-menu-delivery-parity/`：上一交付包默认 CSS 的实际样式对照。

复现入口：指定上述隔离 EXE，运行 `scripts/validate-laplace-webview.mjs --workbench --workbench-distribution-menu --preview-cost`。
