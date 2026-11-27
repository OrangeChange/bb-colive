# BLC 气泡宽度与底部对齐验收

BLC 原版、开放版的隔离主窗口已修正气泡占宽和底部额外留白。事件继续使用共享虚拟列表，保留来源动画、分区大小调整、显示隐藏和阅读位置。

## 气泡内部宽度

固定预留11px滚动条空间会压窄原版经典、仿微信主题的内容；这两套主题的来源规则不预留该空间。共享列表现在分别保留来源的溢出与滚动条宽度规则，由浏览器决定实际占宽。开放版保持其宿主管理滚动容器的行为。

分区尺寸保留小数像素，来源事件内部恢复content-box盒模型。金额按两版各自的来源规则显示，保留必要小数位，避免价格文字宽度改变卡片布局。

## 底部留白

来源入场动画在绝对定位虚拟行内留下了额外滚动溢出，结束后仍可见约130px空白。虚拟行采用布局隔离，保留动画和外溢装饰，滚动范围不再包含这段额外空间。

互动等原生回退行使用既有的独立样式隔离。兼容主题的通配规则不覆盖其字体、头像和行布局；内容挂载前沿用虚拟列表的行高估算，内容就绪后测量实际高度。

## 实际程序验收

环境：同一隔离EXE，五分区，10,000条离线事件。通过WebView2/CDP操作实际主窗口，逐主题与对应来源页面对照。动画结束后取样，尺寸误差阈值为1 CSS px。

| 版本 | 主题数 | 卡片与内部节点最大宽度差 | 最大高度差 | 末条卡片到底部距离的最大差 |
| --- | ---: | ---: | ---: | ---: |
| BLC 原版 | 3 | 约0.15px | 0px | 约0.71px |
| BLC 开放版 | 7 | 约0.15px | 0px | 约0.71px |

- 原版覆盖默认、经典、仿微信；开放版另覆盖基础气泡、糖果色、魔女花嫁昼夜。
- 对照事件文字、颜色、字体声明、内边距、圆角、卡片间距，以及卡片、气泡、头像和用户名的尺寸。
- 两版各追加100条后，弹幕区和原生互动区保持同一阅读锚点，偏差0px。调整左右宽度、上下高度后，弹幕区阅读锚点偏差0px。
- 100%、125%、150%显示缩放下列表保持在分区内；连续五次隐藏/显示弹幕区后，原版锚点偏差约0.4px，开放版0px。
- 原生互动区保留200条历史，仅挂载11行可视及预读内容，滚轮阅读和追加事件后的定位正常。
- 三条消息的短列表分别对照原版仿微信、开放版糖果色主题，宽度和底部距离对照通过。
- 字体、内容投影和行测量的相关检查及类型检查通过。

## 隔离范围

正式注册文件保持不变，共享入口仍只由隔离构建注入。LAPLACE冻结包保持独立保存。

## 已知限制

- 本轮覆盖现场主窗口；副窗口、OBS和样式编辑预览继续原有路径。外部HTML主题支持保持原状。
- 远程字体与外部CSS仍依赖资源可用性。本轮结论针对已验收主题和事件节点，不作为任意外部主题全节点逐像素一致的保证。
- 15秒稳态内存已按相同条件重测：当前包原版299.1–303.4MiB、开放版312.4–325.6MiB；旧包、来源页面和原生回退隔离归因见[稳态内存报告](blc-steady-memory-validation.md)。

## 复核资料

实际程序：`bb-colive-blc-layout-fixed-workbench.zip`。

原始数据与截图位于：

- `docs/local-history/acceptance/laplace-workbench/preview-cost/blc-layout-accepted-original/`
- `docs/local-history/acceptance/laplace-workbench/preview-cost/blc-layout-accepted-open/`
- `docs/local-history/acceptance/laplace-workbench/preview-cost/blc-layout-short-blivechat/`
- `docs/local-history/acceptance/laplace-workbench/preview-cost/blc-layout-short-blivechat-open/`

复现入口：`scripts/validate-laplace-webview.mjs --workbench --workbench-blc --preview-cost`，指定隔离EXE与BLC模式。短列表增加`LAPLACE_BLC_COUNT=3`和指定主题。
