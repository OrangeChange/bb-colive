# BLC 原版滚动条继承修复验收

经典、仿微信的原生互动分区已沿用主题的滚动条宽度策略。隐藏滚动条时保留滚轮阅读，卡片不再被额外的滚动条占位压窄。修改仅位于现场共享渲染器的原生分区内，开放版保留现有规则。

## 样式对照

使用实际隔离EXE，1400×1000视口、100%显示比例、五分区、10,000条离线事件，分别与同主题的原来源页面对照。比较文字、字体、配色、背景、内边距、圆角、卡片和内部节点尺寸、行间距及底部留白。

| 主题 | 原生分区滚动条宽度策略 | 原生卡片宽度 | 来源卡片宽度 | 宽度差 |
| --- | --- | ---: | ---: | ---: |
| 经典 | none | 694.075px | 694.400px | 0.325px |
| 仿微信 | none | 719.438px | 719.200px | 0.238px |

两项样式对照均通过，几何差异小于1 CSS px。原来约11px的宽度差异已消除。

## 滚动与分区调整

两项主题分别完成实际操作验收：

- 滚轮离开底部阅读历史，追加100条事件后保持同一阅读事件和偏移。
- 调整左右分区宽度、上下分区高度后，主区和原生互动区保留阅读位置。
- 隐藏再显示弹幕区、互动区，恢复阅读位置。
- 原生互动区仍共用一个隔离根，不创建逐行原生隔离根。

阅读事件均保持不变，偏移变化最大约0.4px。页面错误、样式对照错误和操作错误均为零。

这些用例同时覆盖隐藏滚动条但仍需滚动、尺寸变化和分区重新挂载三个边缘场景；后续修改滚动条策略时可复用。

## 内置样式与隔离范围

对`resources/theme-catalog`和`src-tauri/style-distribution`中的122个CSS文件逐一比较原文，内容及文件集合均未变化。交付包内除EXE以外的文件与上一隔离包逐字节一致，内置主题CSS没有修改。

正式注册入口、副窗口、OBS和样式预览没有切换。验收使用WebView2/CDP，未使用computer use。

## 隔离包与验收材料

隔离包：`.superpowers/laplace-workbench-package/bb-colive-blc-scrollbar-fixed-workbench.zip`。包内EXE与本次实际验收的`bb-colive-scrollbar-fixed.exe`一致，保留干净的便携初始化数据。

原始结果与截图：[blc-native-partition-scrollbar-fixed](../local-history/acceptance/laplace-workbench/preview-cost/blc-native-partition-scrollbar-fixed/)。其中`blc-blivechat-shared.json`记录两项主题的样式和操作结果，`delivery.json`记录交付核对结果。

复现入口：`validate-laplace-webview.mjs --workbench --workbench-blc --preview-cost`；设置`LAPLACE_BLC_MODE=blivechat`、`LAPLACE_BLC_THEME_MATRIX=1`、`LAPLACE_BLC_MATRIX_CASES=classic,wechat`并指定隔离EXE。
