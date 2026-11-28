# 基础气泡字体缓存与布局验收

版本为最终 1.5.0 日常包，现场脚本 `main-CUwELgAy.js`。验收 EXE 与日常 EXE 逐字节相同，使用用户数据及主题副本，未注入诊断构建。

## 字体加载

正常“样式 → 使用 → 用于现场”流程已经通过 `routeThemeRemoteUrls` 将远程字体请求交给现有资源缓存。主题重新打开后也沿用该地址，无需增加产品转换逻辑。

基础气泡的运行时字体地址为本机资源服务的 `/theme-remote?url=…`，成功后转向 `/theme-resources/remote/…/MiSans-Semibold.ttf`。首次加载在缓存中产生 7,824,000 字节字体文件；页面重新打开后字体继续加载成功，缓存文件修改时间不变。

浏览器报告 `allfonts` 已加载。正文实际字体为 `MiSans`，PostScript 名称 `MiSans-Semibold`，`isCustomFont=true`，采样正文使用 12 个字形。未记录字体跨域错误。

直接请求远端 URL 会因服务器只允许 `https://blc.huixinghao.cn` 而被 CORS 拦截；这与正常日常入口经过缓存加载是两条路径，不能将直接请求的失败认定为日常入口失败。

## 布局

- 五分区正常显示。正文计算字体为 `allfonts`，实际卡片宽度 387.6px，分区可用宽度 388px，无横向溢出，连续虚拟行正常衔接。
- 宽度调整后分区为 404px；高度调整后由 353px 变为 364px，字体和卡片继续显示。
- 阅读中追加消息后仍为同一事件，行相对位置不变。
- 弹幕区隐藏后可见分区为四个，恢复后为五个。

## 文件与交付

内置 CSS、用户主题文件和原始用户数据未修改。产品代码及日常 EXE 无变更，补充基础气泡字体缓存入口、源文本保留和重复解析幂等性的自动检查。

验收明细保存在 `.superpowers/font-cache-validation/reference-results.json`。未进行内存优化，未使用 computer use。
