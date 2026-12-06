# 规划索引

规划文档保存目标和阶段决策，是否实现按当前源码与[项目状态](../project-status.md)判断。

| 文档 | 当前归属 |
| --- | --- |
| [诊断与日志](diagnostics-and-logging.md) | 待确认设计；日常运行记录、按需详细收集、各功能记录范围与验收标准 |
| [事件翻译](danmaku-translation.md) | 主分支已接入、尚未发布；免费路径实测，API 与大模型模拟验证 |
| [TTS 多语言模板与用户名读法](tts-translation-plan.md) | 主分支已接入、尚未发布；五语模板、统一播报入口和姓名读法 |
| [调试模式](../features/debug-mode.md) | 主分支已接入、尚未发布；独立控制窗口和模拟事件链路，工具箱及新版工作台联动留在独立分支 |
| [直播控制](live-control.md) | 1.6.0 已发布；直播间管理、启动预设、OBS 控制与直播回放 |
| [弹幕发送、回复与表情](danmaku-sending.md) | 1.3.0 已接入；主窗口现场悬浮输入、菜单回复与表情发送，当前行为见使用指南 |
| [平台与更新](platform-and-updates.md) | 1.1.0 已接入 Windows 安装／便携更新和双源分发；其他桌面平台仍为后续规划 |
| [BB EventFetcher](event-fetcher-design.md) | 早期设计快照；当前客户端已对接恢复契约 0.3，服务端源码基线 0.7.15，现行说明见云端记录恢复 |
| [云端历史恢复](cloud-history-recovery.md) | 早期恢复方案；旧恢复契约和输入流程已由现行功能替代 |
| [云端同步阶段设计](cloud-sync-phase-1-2-design.md)、[计划](cloud-sync-phase-1-2-plan.md) | 旧 API 与工作树基线，保留追溯；不作为当前未完成清单 |
| [共享协议设计](shared-protocol-package-design.md)、[计划](shared-protocol-package-plan.md) | 协议提取阶段资料；客户端当前恢复协议版本与调用方式见功能文档 |

[云端记录恢复](../features/cloud-recovery.md)维护当前连接、选择范围、进度、档案写入和采集管理规则。未来跨源合并或其他服务接入需要独立需求，不从旧计划自动扩展。
