# BLC 主题与自定义样式验收

原版经典、仿微信的滚动条宽度回归已在滚动条修复隔离包中通过复验，见[修复验收报告](blc-scrollbar-inheritance-validation.md)。本文表格保留初始分区隔离包的对照数据。

2026-11-28。初始分区级原生隔离包的其余主题验收发现一项样式回归：BLC原版经典、仿微信的原生互动卡片比来源样式窄约11px。开放版六个其他内置主题及两版的自定义CSS样例未发现样式对照差异。所有场景的滚动与分区操作通过。基础气泡的一款外部字体未成功加载，字体效果仍有限制。

## 内置主题

| 版本 | 主题 | 样式对照 | 滚动、追加、分区调整及隐藏恢复 |
| --- | --- | --- | --- |
| 原版 | 经典 | 原生互动卡片窄约10.6px | 通过 |
| 原版 | 仿微信 | 原生互动卡片窄约10.8px | 通过 |
| 开放版 | 经典、仿微信 | 通过 | 通过 |
| 开放版 | 基础气泡 | 当前回退字体下通过 | 通过 |
| 开放版 | 糖果色、魔女花嫁-昼、魔女花嫁-夜 | 通过 | 通过 |

每项在实际隔离EXE中加载10,000条相同离线事件、五分区、100%显示比例，并切回原来源页面对照。比较最近十条已挂载卡片的文字、字体、配色、背景、内边距、圆角、卡片及内部节点尺寸、行间距和末行底部留白。几何容差1 CSS px。

每个主题分别滚轮阅读历史、追加100条消息、调整左右宽度与上下高度、隐藏恢复弹幕及互动区。主区和原生互动区均保留阅读事件，偏移变化最大约0.8px；互动区保持一个原生分区根，没有逐行原生根。

## 自定义样式

两版各验证两类CSS，共四个场景，均与来源页面一致，且分别完成上述操作验收。

| 样例 | 实际生效内容 | 结果 |
| --- | --- | --- |
| 文字与配色 | CSS变量、19px正文字号、文字颜色、字距、换行、气泡背景、内边距、圆角 | 两版通过 |
| 结构与装饰 | 分区内容上下留白、正文前的伪元素、倒数第二条弹幕的位置选择器与紫色实线轮廓 | 两版通过 |

位置规则在来源和共享列表中均命中倒数第二条弹幕；轮廓颜色和样式一致。自定义CSS写入隔离验收主题，通过现有主题发布路径应用；每次发布后恢复主题文件内容。样例定义见`scripts/blc-theme-matrix.mjs`。

## 原版宽度差异

经典、仿微信主题规定来源滚动容器`overflow:hidden`，不占滚动条宽度。共享渲染器已将这一规则转换为`--blc-source-scrollbar-width:none`，但新的原生分区内部滚动容器仍采用`scrollbar-width:thin`。

经典主题定点测量：

| 指标 | 当前原生分区 | 来源页面 |
| --- | ---: | ---: |
| 滚动容器外部宽度 | 694.075px | 694.400px |
| clientWidth | 684px | 694px |
| 原生互动卡片宽度 | 683.675px | 694.400px |

两边外框宽度差小于1px，但内部可用宽度相差约10px，与滚动条占位一致。问题出现在原生分区内部，来源弹幕等兼容卡片没有对应差异。

建议修复：原版原生分区沿用外壳的`--blc-source-scrollbar-width`，保持`overflow-y:auto`以继续支持滚轮阅读；开放版保留与其来源一致的细滚动条规则。修改应局限于原生分区的滚动条样式，不改变虚拟列表、分区布局或正式入口。

## 已知限制

- 初始分区隔离包的原版经典、仿微信有上述宽度回归；修复隔离包的结果见本文开头链接。
- 基础气泡CSS引用的`https://i1.xuehusang.cn/font/MiSans-Semibold.ttf`发生`net::ERR_FAILED`。当前结果确认回退字体下的布局与来源一致，不代表远程字体外观已验收。
- 自定义样式结论限定于列出的代表性CSS，不能外推为任意第三方HTML、脚本、远程资源或所有CSS写法均已验证。
- 仅验证隔离程序现场；正式入口、副窗口、OBS和编辑器预览保持现有路径。未使用computer use。

## 验收材料

实际程序为`bb-colive-native-partition.exe`，与已交付`bb-colive-blc-native-partition-workbench.zip`内的EXE一致。

- [场景汇总](../local-history/acceptance/laplace-workbench/preview-cost/blc-native-partition-theme-matrix-summary.json)
- 原版内置主题：`docs/local-history/acceptance/laplace-workbench/preview-cost/blc-native-partition-all-original/`
- 开放版内置主题及自定义文字样例：`docs/local-history/acceptance/laplace-workbench/preview-cost/blc-native-partition-all-open/`
- 原版自定义文字样例：`docs/local-history/acceptance/laplace-workbench/preview-cost/blc-native-partition-custom-original/`
- 两版结构样例：`docs/local-history/acceptance/laplace-workbench/preview-cost/blc-native-partition-structure-blivechat/`与`blc-native-partition-structure-blivechat-open/`
- 原版滚动条定点数据：`docs/local-history/acceptance/laplace-workbench/preview-cost/blc-native-partition-scrollbar/original-scrollbar.json`

入口：`validate-laplace-webview.mjs --workbench --workbench-blc --preview-cost`，指定`LAPLACE_BLC_THEME_MATRIX=1`与`LAPLACE_BLC_MODE`；`LAPLACE_BLC_MATRIX_CASES`可指定场景。滚动条定点入口为`--workbench-blc-scrollbar`。
