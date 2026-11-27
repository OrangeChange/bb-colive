# 现场菜单与礼物特效验收

验收日期：2026-11-28。

LAPLACE、BLC 原版和 BLC 开放版的右键菜单及键盘焦点已修复；礼物特效实际播放验收通过。此前现场功能收口中的这三项缺口已关闭。优化保持冻结，正式入口尚未切换。

## 右键菜单

共享事件交互行将右键事件的稳定事件 ID 和指针坐标交给现有事件菜单，菜单锚点取实际事件行。沿用原有分区边界裁剪、菜单操作与关闭流程。

三套渲染器均验证：右键只打开当前事件的一个软件菜单，菜单位于当前分区内，复制内容对应被右键点击的事件。原有菜单按钮仍可正常打开并操作。

## 键盘焦点

菜单打开时从触发按钮所在的 Document 或 ShadowRoot 判断活动元素，将焦点移到首个可用菜单项。菜单导航限定为可用菜单项，避免 Home 键进入头部头像按钮。

三套渲染器及两版 BLC 的原生回退分区均通过：

- Enter 打开后聚焦首个可用菜单项。
- 上下方向键移动，Home / End 跳到首项 / 末项。
- Escape 关闭，焦点返回同一触发按钮。

两版 BLC 的原生回退区另验菜单复制、收藏实际写入 SQLite 与取消收藏，均通过。

## 礼物特效实际播放

隔离程序调用现有预热方法获取官方索引，按实际礼物的 `effect=2`、礼物 ID 与特效 ID 匹配资源。验收资源为特效 1308、礼物 33530，使用官方配套 VAP MP4 与 JSON；每次视频时长 5 秒。

由实际事件菜单触发播放。播放期间再次触发，确认等待中的特效接续播放；LAPLACE 的第二次触发使用礼物图标的 Enter 键，两版 BLC 使用事件菜单。

| 渲染器 | 完整播放 | canvas 绘制次数 | 有效画面 | 播放后残留播放器 |
| --- | --- | --- | --- | --- |
| LAPLACE | 2 次 | 299 | 通过 | 0 |
| BLC 原版 | 2 次 | 297 | 通过 | 0 |
| BLC 开放版 | 2 次 | 297 | 通过 | 0 |

通过条件包括视频 loadeddata / playing / ended、播放时间实际推进、WebGL 绘制出非空颜色像素，以及两个视频结束后脱离 DOM、播放器宿主移除。播放截图保存在对应证据目录。三套程序均无页面运行错误和视频 error 事件。

## 隔离包与证据

隔离包：`.superpowers/laplace-workbench-package/bb-colive-live-functions-fixed-workbench.zip`。

实际验收程序：`.superpowers/laplace-workbench-package/bb-colive-1.4.0-portable/bb-colive-live-functions-fixed.exe`。隔离标识为 `orange.bbcolive.laplace-workbench`；验收启动时核对标识与本包数据目录。ZIP 内 EXE 与实际验收 EXE 逐字节一致。

122 份内置 CSS 与既有基线内容一致；LAPLACE 和两个 BLC 的正式注册文件无差异。未使用 computer use。

类型检查、兼容事件桥与礼物入口回归、菜单及收藏回归通过。最终结论依据上述实际 EXE 操作结果。

逐项结果与截图：`../local-history/acceptance/laplace-workbench/preview-cost/live-menu-gift-final/`，包含 `live-functions-shared.json`、`live-functions-blivechat.json` 和 `live-functions-blivechat-open.json`。

复验设置 `LAPLACE_WORKBENCH_EXE` 为上述程序，设置 `LAPLACE_PREVIEW_VARIANT=live-menu-gift-final`、`LIVE_FUNCTION_EFFECT=1`，分别设置 `LIVE_FUNCTION_MODE=shared`、`blivechat`、`blivechat-open`，使用 `scripts/validate-laplace-webview.mjs --workbench --workbench-live-functions --preview-cost`。官方资源样例元数据位于 `.superpowers/live-gift-effect-sample.json`。

## 验收边界

本次实际播放覆盖现场手动触发、重复触发排队及结束清理。事件由隔离回放准备，索引与播放资源来自官方接口；未使用真实账号连直播间，不将该结果扩展为网络事件解码、自动特效或副窗口 / OBS 的新增验收结论。

其他主题外观、滚动与分区调整沿用此前已通过且未受修改的验收结果；本次未重跑主题矩阵或内存测量。
