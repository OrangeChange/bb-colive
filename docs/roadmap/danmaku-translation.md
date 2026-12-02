# 事件翻译

开发分支：`feat/danmaku-translation`。

## 功能范围

- 独立翻译板块，支持自动翻译新弹幕、菜单翻译及播报译文。
- 普通文字弹幕、SC 正文，以及礼物、盲盒、会员、成就、互动、天选、红包和系统事件的显示文案。原始事件、用户名、身份数据、金额、数量、素材和活动口令不改写。
- MyMemory 免费路径、LibreTranslate、DeepL、Google Cloud Translation、Azure Translator、百度、有道、彩云小译；Gemini、OpenAI 兼容与 Claude 协议，以及自定义 HTTP。
- 全局统一目标语言；现场、所有副窗口、OBS、回看分别选择原文、双语或译文。
- 五个原生主题、置顶栏、系统顶部提醒及小铃铛；BLC／开放版／LAPLACE 在各自支持的事件结构内接收名称和会员文案。
- 回看读取已有译文，手动触发缺失译文；语音播报可使用默认目标语言的译文。
- 按服务能力提供官方术语、语境、风格和高级参数；不自动上传完整房间历史。

## 请求与保存

主窗口统一调度，最多两个并发、一百个待译任务；自动任务等待三十秒过期，限流暂缓一分钟。事件、语言及翻译配置相同的请求复用结果。设置变化及撤回后的迟到结果不写入。

译文保存在独立 `translation.json`，最多五千个缓存项并限制序列化体积。动态内容按字段保存；名称按翻译配置复用。事件翻译状态与共享名称分开记录，关闭自动翻译不使新事件自动套用缓存名称。密钥由系统凭据库保存。原文归档及导出不被改写。输出窗口与 OBS 只接收设置及结果，不持有密钥，不重复请求。

## 验收

免费服务使用合成文本实测；API 与大模型使用模拟响应验证，未调用付费凭据。程序在独立数据目录运行，不替换日常版本，不合并、推送或发布。

使用方法及限制见[用户指南](../user-guide.md#事件翻译)。实施验证见[实施计划](danmaku-translation-plan.md)。

## 事件文案

固定事件词条覆盖简中、繁中、英语、日语和韩语五种目标语言，在本机显示，不请求外部服务。动态名称、条件、房间标题、平台说明及未知成就文案交给所选服务；名称遵循该服务已配置的术语能力，不将机器译名标成 B 站官方译名。

成就已知句式只切换固定部分，主播名与数值高亮保留；未知句式保留两行结构并保护高亮片段。未知协议事件及原始报文不自动发送。固定词条清单见 `docs/translations/event-translation-list.csv`，通过 `npm run translations:events` 导出。

## 核心五语服务兼容调查

核对日期：2026-12-02。核心范围为简体中文、繁体中文、英语、日语、韩语；默认显示这五种语言，其他已支持语言可展开选择。

| 服务 | 核心五语基础翻译 | 限制与依据 |
| --- | --- | --- |
| Google Cloud Translation | 官方支持 | Basic／Advanced 的功能、术语表和模型分别判断；[语言支持](https://docs.cloud.google.com/translate/docs/languages)。 |
| Azure Translator | 官方支持 | 动态词典另有语言方向要求；[语言支持](https://learn.microsoft.com/en-us/azure/ai-services/Translator/language-support)。 |
| DeepL | 基础文本翻译覆盖 | 来源、目标及高级功能以语言能力接口为准，不能将某语言的翻译支持等同于全部高级参数可用；[语言能力](https://developers.deepl.com/docs/getting-started/supported-languages)。 |
| 百度通用翻译 | 官方支持 | 使用 zh／cht／en／jp／kor；账号术语库按其语言方向生效；[通用翻译文档](https://api.fanyi.baidu.com/doc/11)。 |
| 有道通用翻译 | 官方支持 | 使用 zh-CHS／zh-CHT／en／ja／ko；领域翻译仅中英，术语表以账号开通方向为准；[文本翻译文档](https://ai.youdao.com/DOCSIRMA/html/trans/api/wbfy/index.html)。 |
| 彩云小译 | 五种语言均在支持范围，但不任意互译 | 简中、繁中可相互转换，也可与英、日、韩双向翻译；英、日、韩之间无直接翻译方向；[官方方向表](https://docs.caiyunapp.com/lingocloud-api/index.html)。 |
| MyMemory | 重点方向已用合成文本实测 | 中英、中日、中韩双向与简繁双向共八个方向返回成功译文；没有据此宣称所有语言对和文本均已验收；[接口规范](https://mymemory.translated.net/doc/spec.php)。 |
| LibreTranslate | 由所连实例决定 | 查询实例 /languages 的 code 和 targets，繁中不能固定假设为 zh-TW；[语言接口](https://docs.libretranslate.com/api/operations/languages/)、[上游代码映射](https://github.com/LibreTranslate/LibreTranslate/blob/main/libretranslate/language.py)。 |
| Gemini／Claude／OpenAI 兼容 | 由实际模型决定 | 协议兼容不证明模型支持全部语言；现有服务与模型设置保留。 |
| 自定义 HTTP | 由用户配置的服务决定 | 按接口约定传递语言；不能预设其支持五语或自动识别。 |

### 免费路径实测

通过独立测试程序的真实翻译传输入口请求 MyMemory，仅提交合成欢迎语。中文分别译为英、日、韩，英、日、韩分别译为简中，以及简繁双向转换，八个方向均返回 200 与相应译文。简体“欢迎来到直播间，请发送弹幕。”返回繁体“歡迎來到直播間，請發送彈幕。”，反向转换也正确。其他需凭据的服务依据官方文档和现有模拟验证，不记为真实账号联调。

### 语言选择与自动识别

目标语言提供简中、繁中、英语、日语和韩语五种；来源语言按服务支持情况提供更多选择，已有配置与译文保留。明确来源时隐藏服务不支持的目标方向；自动来源使用可用目标并集，遇到不支持的方向保留原文并提示。切换服务不自动替换语言，无效选择需重选。

简繁中文分别识别；MyMemory 对无法判断的短句提示指定来源，不默认按英语处理。LibreTranslate 查询实例 `/languages` 中的实际代码及 targets。语言方向错误与术语、领域或模型参数错误分别提示，同一配置下重复语言错误合并。


## 翻译控制

事件菜单已有译文时提供“重新翻译”，绕过当前事件缓存，失败保留旧译文；共享名称使用当前事件的独立结果覆盖，不替换其他事件。自动范围默认全开，折叠设置弹幕、SC、礼物与大航海、活动、互动及系统消息。范围同时用于自动译文播报，菜单翻译及已有译文不受限制。

页头仅在处理任务、限流或发生错误时显示反馈。限流显示恢复新消息的等待时间，跳过的内容可从事件菜单重试。

### 高级选项

不适用的设置保留但不发送，界面禁用相应控件。DeepL 读取文本翻译语言能力，判断术语、语气和风格；微软动态词典要求明确来源且包含英语方向；有道专用领域限定中英。Google 的大小写选项随术语表配置启用，微软备用来源仅用于自动来源，回退选项随自定义类别或领域启用。未知账号权限、术语表字典和模型可用性通过测试翻译确认。

依据：[DeepL 语言能力](https://developers.deepl.com/docs/languages/using-the-languages-api)、[DeepL 文本翻译](https://developers.deepl.com/api-reference/translate/request-translation)、[Azure 动态词典](https://learn.microsoft.com/en-us/azure/ai-services/translator/text-translation/how-to/use-dynamic-dictionary)、[有道文本翻译](https://ai.youdao.com/DOCSIRMA/html/trans/api/wbfy/index.html)。

### 五语语境

[合成样例与实际译文](../translations/danmaku-translation-samples.md)覆盖短句、混合语言、专名、参与条件和系统说明，使用免费路径验证简繁、英、日、韩。姓名、表情及事实数值保留，笑声表达允许本地化。韩语动态条件复用本地平台术语，不给自由弹幕强制套用词典。
