# WowIPTV Desktop

[English](README.md)

基于 Wails v3 + Go + Vue 3 + TypeScript 的多源 IPTV 桌面播放器。支持 Xtream 与 M3U 源，涵盖直播、电影（VOD）、剧集、EPG、搜索、收藏、历史等功能，深色毛玻璃 UI，中英双语，14 种主题色。

## 功能特性

- **多源管理** — 添加 / 编辑 / 切换 / 删除 Xtream（player_api.php）或 M3U（URL）源；按源隔离 SQLite 缓存，互不污染
- **直播** — 分类频道列表 + EPG 时间轴，点击即播，断流自动重连（3 次退避），侧栏宽度可调
- **电影 & 剧集** — 分类、搜索、网格/横排布局，详情页演员头像（TMDB），观看进度与「继续观看」
- **EPG** — 频道列表短 EPG + 独立全屏 EPG 时间轴页
- **播放器** — ArtPlayer + mpegts.js（`.ts`/`.mkv`）+ hls.js（`.m3u8`），倍速 0.5–2x，剧集自动连播，VOD 进度保存
- **收藏 / 历史 / 最近添加** — 独立页面、分类标签页、一键清空
- **全局搜索** — 同时搜索直播、电影、剧集
- **设置** — 语言（中文 / English / 跟随系统）、14 主题色、默认倍速、自动连播、TMDB API Key、数据清理
- **Go 代理** — 内置 `http_request` 与图片代理，绕过 CORS 限制
- **i18n** — 中英双语（vue-i18n）

## 技术栈

| 层 | 选型 |
|---|---|
| 框架 | Wails v3（Go）+ Vue 3 + TypeScript |
| UI | Tailwind CSS 4、Naive UI、深色毛玻璃 |
| 状态 | Pinia |
| 路由 | vue-router（hash） |
| HTTP | ofetch，Go 代理兜底 CORS |
| 存储 | modernc.org/sqlite（纯 Go 无 CGO），数据访问层在 Go 侧 |
| 播放器 | ArtPlayer + mpegts.js + hls.js |
| i18n | vue-i18n |

## 快速开始

### 环境要求

- [Go](https://go.dev/) 1.25+
- [Node.js](https://nodejs.org/) 20+ 与 [pnpm](https://pnpm.io/)
- [Wails v3 CLI](https://v3.wails.io/getting-started/installation/)（`go install github.com/wailsapp/wails/v3/cmd/wails3@v3.0.0-beta.3`）
- [Task](https://taskfile.dev/)（`go install github.com/go-task/task/v3/cmd/task@latest`）— Wails 构建脚本依赖

### 开发

```bash
wails3 dev
```

前端由 Vite dev server 热更新，自动连接应用窗口。

### 构建

```bash
wails3 build                  # 生产构建（前端 + 二进制）
wails3 task bindings          # 修改 Go 服务后重新生成 TS 绑定
```

产物在 `bin/`。

### 打包

```bash
wails3 task package           # 当前系统安装包（Windows NSIS、macOS .app/dmg、Linux deb/rpm/appimage）
```

## 项目结构

```
internal/
├── db/           # SQLite 初始化、表结构、迁移与分域仓储
├── services/     # 绑定给前端的 Go 服务（HTTP 代理、数据访问、窗口、对话框…）
frontend/
├── src/          # Vue 应用：api/、components/、composables/、i18n/、router/、stores/、types/、views/
├── bindings/     # 自动生成的 TS 绑定（wails3 generate bindings）
└── dist/         # 前端构建产物，嵌入二进制
main.go           # 应用入口：窗口配置、服务注册、单实例
```

## 免责声明

本项目仅为 IPTV 流播放客户端，不托管、不提供任何内容。请确保你对所配置的流拥有合法访问权，并遵守当地法律与版权条款。

## 许可证

[MIT](LICENSE) © 2026 jack
