# LAPLACE 定位与开关峰值对比

继续保留共享列表现有的 `translateY` 定位。绝对 `top` 能减少合成图层，但两套主题的内存结果不同，没有足够依据将它作为通用内存优化。

连续开关的提交峰值主要与逐项变化产生的中间布局、绘制及 GPU 资源保留有关。保持字体和属性样式注册不变没有消除峰值；消除同一批操作的中间布局后，GPU 提交峰值明显下降。提交与实际独占驻留内存的变化幅度不同。

## 定位对比

同一个独立 Tauri release 包包含两份生产前端构建，仅共享虚拟行的定位表达式不同。原生行保持原实现。两者从空白验收页启动，使用相同字体和资源地址，不预先加载另一种列表。

WebView2 为 `Edg/158.0.4370.33`，视口固定为 1400×1000 CSS 像素。每轮使用新进程，初始 10,000 条事件，字体加载完成后追加十批、每批 100 条；每批间隔 200 ms，末批后等待 600 ms。每套主题、每种定位各三轮，交换执行顺序。

表中为三轮中位数，内存单位 MiB，耗时单位 ms。私有提交统计本实例完整进程树的 `PrivateMemorySize64`；私有工作集取 Windows 进程计数器 `WorkingSetPrivate`，反映独占驻留页。

| 主题 | 定位 | 私有提交 | 私有工作集 | GPU 私有提交 | JS 堆 | 合成图层 | 追加区间任务耗时 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| simple | translateY | 517.4 | 251.0 | 262.3 | 26.6 | 158 | 1814.5 |
| simple | top | 532.5 | 250.7 | 278.5 | 26.9 | 99 | 1756.7 |
| bubble-next | translateY | 543.6 | 254.3 | 286.5 | 26.9 | 100 | 1304.1 |
| bubble-next | top | 524.1 | 247.9 | 270.2 | 26.9 | 60 | 1487.1 |

simple 的提交范围分别为 502.1～565.1、531.8～540.0 MiB；bubble-next 分别为 538.8～621.2、517.8～527.7 MiB。提交存在轮间波动。

simple 改为 top 后，提交中位数增加约 15 MiB，私有工作集基本不变。bubble-next 的提交降低约 20 MiB、私有工作集降低约 6 MiB，追加区间任务耗时增加约 14%。图层更少不必然意味着驻留内存更低，当前不采用全局替换或按这两套样本设置主题特例。

本轮采用空白页启动，与 [前一组桌面采样](laplace-webview2-validation.md) 的原生列表启动过程不同，跨报告的绝对值不用于计算优化收益。图层在追加到 11,000 条后采样，随可见事件内容与动效状态变化。

## 样式、滚动和分区调整

两份构建完成 15 套主题的明暗模式及两套 125% 缩放，共 32 组比对。比较相同事件的文本、宽高、字体、颜色、背景、边距、滤镜和阴影，尺寸差异小于 1 像素。动态呼吸阴影使用同一动画时间点采样。代表主题截图保存在验收目录。

simple、bubble-next 在 125% 缩放下分别执行快速往返滚动，两种定位共四组检查，每组十六次滚动后的视口均有已挂载事件；反向排列后能够回到最新事件。

两种定位均通过收藏、明暗切换保留节点、键盘滚动、追加、隐藏恢复及横纵分区调整。阅读时始终保持同一事件：translateY 的最大位置变化约 0.15 像素，top 约 0.40 像素。

## 连续开关

固定 10,000 条事件和 bubble-next，连续十二次隐藏、恢复五个区域，随后等待、离开页面并做资源回收诊断。各组保持相同主题与数据。

先在操作阶段执行 GC，比较存活对象和定位差异。表中为各阶段记录的最高值，不能作为逐帧峰值。

| 组别 | 最高私有提交 MiB | 最高私有工作集 MiB | 最高 GPU 提交 MiB |
| --- | ---: | ---: | ---: |
| translateY，正常逐项开关 | 865.7 | 277.5 | 612.8 |
| top，正常逐项开关 | 818.2 | 281.9 | 553.4 |
| translateY，保持主题字体及属性注册 | 863.3 | 276.1 | 593.7 |

保持注册组始终只有一份主题资源样式，区域宿主仍正常卸载。其峰值与普通组接近，说明重复注册不足以解释主要峰值。top 的提交峰值较低，私有工作集峰值反而略高，也没有形成一致的内存收益。

### 自然回收与中间布局

不主动执行 GC，持续记录进程计数器，同时保留操作阶段快照。普通逐项开关记录 154 个连续采样点，中位间隔约 1.15 秒；同批合并组记录 141 个，中位间隔约 1.10 秒。下表取连续记录和阶段快照中的最大观测值。

| 组别 | 最高私有提交 MiB | 最高私有工作集 MiB | 最高 GPU 提交 MiB |
| --- | ---: | ---: | ---: |
| 正常逐项开关 | 952.2 | 362.0 | 610.0 |
| 同批开关只呈现最终布局 | 645.3 | 349.4 | 295.5 |

合并组仍调用同一批复选框的现有处理逻辑，使用相同事件、样式与资源注册流程，将整批开关放在一个浏览器任务中执行，消除逐项变化间的中间布局和绘制。GPU 提交峰值减少约 314 MiB，总提交减少约 307 MiB；独占驻留内存只减少约 13 MiB。

逐项开关时，其余区域会多次改变可用宽高，产生不同尺寸、不同可见内容的布局与绘制。GPU 运行时保留其中一部分资源，使提交峰值显著高于最终稳定布局。字体注册保持不变仍有峰值，而消除中间布局后明显下降，支持这一因果判断。没有将它归因到某个未经单独测量的阴影或滤镜。

普通自然回收组隐藏 30 秒后，提交约 414.5 MiB、私有工作集约 248.5 MiB；离开页面后约为 412.5、245.9 MiB。诊断内存压力通知使 GPU 提交从约 161.2 降至 84.1 MiB，私有工作集只从约 245.9 降至 242.1 MiB。这说明提交中有可回收的 GPU 资源，不能把提交峰值等同为同等大小的物理 RAM 占用。

带 GC 的普通组，隐藏后宿主与字体节点归零，离开页面后 JS 堆约 1.1 MiB、DOM 四个节点。自然回收组的堆计数包含尚未回收的旧文档与垃圾，不能直接当作存活引用。各轮存活堆、文档与资源回收结果未显示持续累积的事件引用。

## 实施判断

- 保留现有 translateY。top 仍作为独立构建对照，不进入共享列表默认实现。
- 保持逐项操作的即时布局反馈。合并组用于隔离峰值原因，不是已经交付的正常操作优化。
- 后续优先查找同一次配置变更内部的重复布局提交，并评估当前渲染环境的样式表与绘制资源复用；收益仍需在正常操作路径中同时比较提交和私有工作集。
- 保持正式入口、主题字体、阴影、遮罩、动画及分区行为。

## 已知限制

- 三轮定位采样和十二次开关不是长期泄漏证明；约一秒的计数器采样也不是逐帧峰值上限。
- 合并组同时减少中间布局、组件处理及绘制；没有细分到每一种 GPU 缓存或驱动分配类别。保留资源组是一项诊断隔离，不是新的产品生命周期策略。
- 验收范围为独立五区原型及内置主题，不包含正式直播连接、任意自定义 CSS、BLC、副窗口和 OBS。私有工作集更接近独占驻留内存，但仍不替代用户当前正式工作台的实际占用。

## 复现与记录

[原始对照数据、快照与截图](../local-history/acceptance/laplace-positioning/) 包含 `comparison.json`、`row-presentation.json`、`row-scrolling.json`、两种定位的 `operations.json`，以及各组 `retention*.json` 和连续计数器 `retention*.jsonl`。

```powershell
node scripts/build-laplace-validation.mjs --positioning
$env:CARGO_TARGET_DIR = "$PWD/.superpowers/webview2-laplace/build"
npm run tauri -- build --no-bundle --config tests/fixtures/compat/laplace-positioning.tauri.json
$env:LAPLACE_ROW_VARIANT = 'transform'
node scripts/validate-laplace-webview.mjs --row-memory
node scripts/validate-laplace-webview.mjs --row-presentation
node scripts/validate-laplace-webview.mjs --row-scrolling
node scripts/validate-laplace-webview.mjs --retention
node scripts/validate-laplace-webview.mjs --retention --hold-theme-resources
node scripts/validate-laplace-webview.mjs --retention --natural-retention
node scripts/validate-laplace-webview.mjs --retention --natural-retention --coalesce-switches
$env:LAPLACE_ROW_VARIANT = 'top'
node scripts/validate-laplace-webview.mjs
node scripts/validate-laplace-webview.mjs --retention
```

运行前使用独立构建目录中的便携数据目录及标记，沿用 [桌面验收配置](laplace-webview2-validation.md)。构建关闭输出目录清理。脚本核对独立程序标识和数据目录，只操作并关闭自身启动的实例。
