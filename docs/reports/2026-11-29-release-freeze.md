# 1.5.0 优化冻结与 Git 收口

版本固定为 1.5.0，停止扩展优化。日常包位于 `release/BB-CoLive-1.5.0/bb-colive.exe`，沿用原用户数据目录。

## 已提交内容

| 提交 | 范围 |
| --- | --- |
| `08842e37` | 榜单工作台、主播卡文字、切换入口和滚动测量 |
| `482214a9` | 主题库缩略图缓存、兼容预览、导入界面及验收记录 |
| `93d0764c` | 历史收益轻量分页、Worker 回算、金额及并发验证 |

本轮共提交 56 个文件的源码、测试和验收记录。源码基于 `main`；`feat/room-workbench` 为另一工作树，未纳入本次提交。版本号在 package.json、Cargo.toml 和 tauri.conf.json 中均为 1.5.0。

金额及日常包实际验证见 [启动收益验收](2026-11-29-startup-paid-totals.md)。较早的缩略图验收记录保留当时结果，当前启动收益状态以该记录为准。

## 发版检查

TypeScript 和界面翻译检查通过。全量 Node 检查共 3285 项，3275 通过、10 项失败；没有取消或跳过项。当前不能标记为全量检查通过。

| 用例 | 失败信号 |
| --- | --- |
| 来源右键打开软件菜单 | JSDOM 环境未提供全局 getComputedStyle |
| 兼容主题根作用域与背景 | 断言只接受直接 surfaceStyle，当前实现包含 sharedMode 分支和 overflowAnchor |
| 未读提示方向 | 断言要求文本箭头 span，实际输出不匹配 |
| 回看事件 CSS 语义选择器 | 断言不接受 aria-expanded 属性选择器 |
| 信息元素形式选择器 | 断言要求旧 ui-select-trigger 选择器 |
| 身份优先级尺寸 | 断言要求旧 ui-select-trigger 选择器 |
| 回看菜单能力 | 源码表达式断言不匹配 |
| 副窗口颜色弹层布局 | 断言要求旧 getColorPopoverPlacement 调用 |
| 颜色浮层关闭和焦点 | 组件树查找返回 null |
| 共享 Portal 层级 | 断言只接受无属性 Portal，当前 Portal 接受 container |

第一项为已确认的测试环境缺项。其余项保留失败事实；未将源码结构断言不匹配直接认定为实际功能故障，也未将其全部认定为测试误报。发版前仍需逐项判定。冻结期间未据此修改产品或测试断言。

完整本机检查记录：`.superpowers/archive-startup-20261129/release-node-tests.log`。

## 保留但不提交的内容

- 六个 `dist-laplace-*` 目录：本地验证构建输出，共 4819 个文件。
- `src-tauri/style-distribution.shared-link/`：本地样式分发副本，166 个文件。
- 日常 exe、临时验收数据及用户数据按现有规则不进入 Git。

上述目录保留原状，不执行删除。另一个工作台工作树的未提交内容由对应任务处理。

本次仅创建本地提交，没有推送、创建发布标签或发布版本。
