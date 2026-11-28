# NetNewsWire for Windows

基于 [Ranchero Software NetNewsWire 7.3](https://github.com/Ranchero-Software/NetNewsWire)（MIT 许可）高保真打造的 Windows 桌面版 RSS / Atom / JSON Feed 阅读器，将原版 macOS 的 iCloud (CloudKit) 同步完整替换为 **Google Drive 云同步**。

## 核心还原特性（99%+ 对齐 NetNewsWire 7.3）

- **完整视觉与布局**：
  - 经典三栏布局（侧边栏 + 时间线 + 文章正文）与 **分栏布局（上下栏表格，Column Layout）** 一键切换
  - 精确还原 NetNewsWire 7.3 浅色 / 深色 / 跟随系统配色（官方 `#086AEE` / `#5E9EF4` 强调色与 `#EBA100` / `#F9C634` 星标色）
  - 完整内置全部 **11 套官方文章主题**（`Default` + `Appanoose`、`Biblioteca`、`Gray`、`Hyperlegible`、`NewsFax`、`Plum`、`Promenade`、`Sepia`、`Tiqoe Dark`、`Verdana Revival`），并支持安装自定义 `.nnwtheme` 主题包
  - 状态栏支持点击切换计数模式（未读数 / 文件夹与源数 / 最近更新）及快捷切换文章主题
  - **简体中文 + English** 原生双语，支持在偏好设置中一键切换
- **完整订阅与解析引擎**：
  - 支持 **RSS 0.9x/1.0/2.0**、**Atom 0.3/1.0**、**JSON Feed 1.0/1.1**、**RSS-in-JSON**、Media RSS、iTunes 播客附件
  - 内置 FeedFinder 网址自动探测、OPML 2.0 导入导出、首次启动内置官方 `DefaultFeeds.opml`
  - 完整移植 `ArticleRenderer` + `PrimaryMedia` + `Enclosures` + `ArticleRenderingSpecialCases` + `newsfoot.js` 行内脚注浮窗
  - 本地 **阅读器视图（Reader View / 全文提取）**（基于 Mozilla Readability，无需私有 API Key）
  - 原生 **SQLite + FTS5 全文搜索** 与撤销/重做（Undo/Redo）
- **Google Drive 同步（替代原版 iCloud）+ 全系第三方同步服务**：
  - **Google Drive API v3（OAuth 2.0 PKCE 桌面授权）**：支持直接导入 Google Cloud `credentials.json` 或填写 Client ID，通过 `127.0.0.1` 本地回环授权，支持隐藏 `appDataFolder` 或可见 `NetNewsWireSync` 目录
  - **Google Drive 本地同步目录（零配置直连）**：直接指向 Google Drive for Desktop 挂载盘文件夹（如 `G:\My Drive\NetNewsWireSync`），零密钥配置即可跨电脑自动同步订阅与已读/星标状态（LWW 时间戳冲突合并）
  - 内置 **Google Drive 存储统计与清理窗口**（对应原版 `iCloud Storage Stats`）
  - 同时支持 **本地账户（我的电脑）**、**Feedbin**、**Feedly**、**FreshRSS**、**Inoreader**、**BazQux**、**The Old Reader**、**Miniflux**、**NewsBlur**
- **完整工具窗口与原版快捷键**：
  - 5 标签页偏好设置（通用 / 账户 / 外观 / 时间线 / 高级）
  - 独立浮动 **简介检查器（Inspector `Ctrl+I`）**、**恐龙源（Dinosaurs `Ctrl+6`）**、**当前活动（`Ctrl+7`）**、**活动日志（`Ctrl+8`）**、**错误日志（`Ctrl+9`）**、**账户统计**、**键盘快捷键速查**、**关于窗口**
  - 100% 还原原版单键快捷键：`Space` 滚动/下一未读、`N` 下一未读、`R`/`U` 已读/未读、`S` 加星、`K` 全部已读、`M`/`L`/`O`、`B`/`Enter` 浏览器打开、`A`/`Z` 上下源、`Ctrl+1/2/3` 跳转智能源等

## 开发与打包

```bash
npm install
npm run dev          # 启动开发模式
npm run typecheck    # TypeScript 类型检查
npm test             # 运行单元测试 (Vitest)
npm run build        # 编译生产代码
npm run dist:win     # 打包 Windows NSIS 安装包与 Portable 绿色版 (.exe)
```

## License

MIT License — 致敬 Brent Simmons 与 Ranchero Software 团队打造的经典开源项目 [NetNewsWire](https://netnewswire.com/)。
