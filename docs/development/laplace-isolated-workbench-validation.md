# 完整隔离工作台验收

完整工作台的现场主列表已接入 LAPLACE 共享虚拟列表和分区 Shadow DOM。专用 Vite 构建替换主列表解析器，正式入口保持原有实现。隔离程序使用独立应用标识、便携数据目录和 OBS 服务端口 17929。

## 实际程序结果

使用便携 EXE、WebView2 和 10,000 条离线样例验收。多区布局为五个共享宿主、一个主文档；同一主题切回原渲染器时为五个 iframe、六个文档。

追加 100 条消息、互动区隐藏恢复、左右宽度调整和弹幕互动高度调整均通过。阅读事件保持 isolation-9959，纵向偏移保持 -41.100006 像素。simple 与 bubble-next 切换后五区正常挂载。进入样式页时文档数为四，返回现场后为一，五个共享宿主恢复。

当前主题的构造样式表在分区全部隐藏再恢复时保持同一对象，解析次数保持四次；更换主题释放旧引用。隐藏区域的 DOM 与字体节点卸载。

## 内存与已知问题

消除重复样式表解析的收益已经确认，尚不能证明进程内存大幅下降。完整程序经过原 iframe 对照、主题切换和样式页后，私有工作集约 587 MiB，私有提交约 1,033 MiB。这是混合操作后的单次观测，不能作为共享渲染的独立收益比较。预览文档已经卸载，进程内存仍有保留，后续应集中定位编辑器和渲染资源生命周期。

两条 `The resource id … is invalid.` 页面错误来自已完成 HTTP 请求的超时取消，原生和共享两组均复现。原生对照及编辑器内存定位见 `laplace-workbench-memory-diagnosis.md`。

仅使用离线样例验收渲染。真实账号连接、档案收藏持久化，以及 BLC、副窗口、OBS 的迁移不在本次接入结果内。

证据：`docs/local-history/acceptance/laplace-workbench/workbench.json`、`workbench-verified.png`。便携包位于 `.superpowers/laplace-workbench-package/bb-colive_1.4.0_x64-portable.zip`。
