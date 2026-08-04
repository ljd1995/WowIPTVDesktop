# WowIPTV Tauri → Wails v3 迁移设计

日期：2026-08-04
状态：已确认（用户逐节批准）

## 背景

旧项目 `D:\study\WowIPTVDesktop` 是 Tauri 2 桌面应用（Vue 3 + Vite + TS + naive-ui + artplayer），功能完整：Xtream/M3U 源、直播、点播、剧集、EPG、收藏、历史、搜索、多语言、自绘标题栏、检查更新。目标：迁移到 `D:\study\WowIPTVDesktopGo`（Wails v3 beta，Go 1.25），全量对等迁移。

## 现状盘点

**旧项目 Tauri 依赖面（薄）**：
- 4 个 Rust command：`http_request`（reqwest GET + LRU 缓存 200 条 / TTL 300s）、`http_image`（base64 + mime，TTL 3600s）、`read_file`、`app_version`
- 插件：`plugin-sql`（SQLite，16 表）、`plugin-dialog`（文件选择）、`plugin-opener`（openUrl）、`plugin-single-instance`
- 窗口：`decorations: false`、`maximized: true`、min 720×520，`getCurrentWindow()` 自绘标题栏
- **SQL 全在前端 TS**（94 处调用，8 个文件：db/index.ts 建表迁移、sourceStore、liveStore、vodStore、seriesStore、syncStore、progressStore），Rust 侧无任何 SQL

**新项目（WowIPTVDesktopGo）**：Wails v3 骨架，module 名 `changeme`，演示 GreetService，前端 Vue hello world。

## 决策记录

| 决策 | 选择 |
|---|---|
| 迁移范围 | 全量对等迁移 |
| SQLite 驱动 | modernc.org/sqlite（纯 Go 无 CGO） |
| 前端测试 | 不迁移（删除 *.test.ts 与 vitest 配置） |
| 命名 | module 改 `wowiptvdesktop`，应用名 `WowIPTV` |
| 旧数据 | 全新开始，不继承旧 Tauri 库 |
| 前端调用方式 | 方案 C：直接用 wails 生成绑定，不做适配层 |
| SQL 归属 | 数据访问层放后端 Go，前端不残留 SQL |
| 播放器全屏 | 不做定制（artplayer 内置 `fullscreen: true`），删除 workaround 代码 |
| 数据库位置 | `%LOCALAPPDATA%\WowIPTV\wowiptv.db`（xdg 包） |

## 总体架构

```
WowIPTVDesktopGo/
├── main.go                # 应用入口：窗口配置、服务注册、单实例
├── internal/db/           # 数据访问层（modernc.org/sqlite）
│   ├── database.go        # 初始化、建表（16 表）、迁移 —— 从 src/db/index.ts 移植
│   ├── sources.go         # 源 CRUD + 激活状态
│   ├── live.go            # live_categories/live_streams/epg_entries
│   ├── vod.go             # vod_categories/vod_streams/vod_infos
│   ├── series.go          # series_categories/series_items/seasons/episodes/series_info
│   ├── favorites.go       # 三张收藏表 + watch_progress
│   └── progress.go        # 播放进度
├── internal/services/     # 绑定服务（对前端暴露）
│   ├── http_service.go    # HttpRequest/HttpImage（对等移植 http.rs）
│   ├── database_service.go# 数据访问层薄壳
│   ├── file_service.go    # ReadFile
│   ├── app_service.go     # AppVersion
│   ├── dialog_service.go  # OpenFile
│   ├── opener_service.go  # OpenUrl
│   └── window_service.go  # 兜底：isMaximized/尺寸变化监听（仅当 runtime 缺 API 时启用）
├── frontend/              # 旧项目 src/ 整体复制 + 依赖调整
│   ├── src/               # 业务代码零改动（除 8 个 Tauri 接触点）
│   ├── bindings/          # wails3 generate bindings 生成
│   └── package.json       # 去 @tauri-apps/*，加 @wailsio/runtime
└── Taskfile.yml           # bindings / build 任务
```

## Go 后端详设

### HttpService（移植 http.rs，行为对等）
- `HttpRequest(url string, query map[string]string, timeoutMs int64, method string) (HttpResponse, error)`
  - `HttpResponse{ ok bool, status u16, body string, contentType string }`（json tag camelCase）
  - query 排序 + URL 编码与 Rust 逐字节一致：大写 `%XX`、空格 `%20`（**不用** Go `url.Values.Encode` 的 `+`）
  - LRU 缓存 200 条、TTL 300s，仅 2xx 入缓存
  - UA `WowIPTV/0.1`，默认超时 30s，仅 GET（`method` 参数保留兼容，行为与旧版一致——忽略）
- `HttpImage(url string) (ImageResponse, error)`：`{ base64, mime }`，TTL 3600s，非 2xx 返回 `HTTP <status>` 错误

### DatabaseService（数据访问层）
- 方法按调用场景命名（如 `ReplaceLiveStreams(sourceId, rows)` = DELETE + 批量 INSERT 单事务）
- 每个 service 方法对应一个 repository 函数
- Go struct 字段 json tag 用 camelCase（`categoryId`、`streamId`…），保证前端类型与旧代码对齐
- NULL 扫描用 nullable 类型，前端 TS 侧统一 cast
- 绑定服务按域拆分：`SourcesService`、`LiveService`、`VodService`、`SeriesService`、`FavoritesService`、`ProgressService`
- 建表/迁移 SQL 原样移植，schema 与旧版一致（16 表 + `added`/`m3u_content` 迁移逻辑）

### 其余服务
- `FileService.ReadFile(path) → string`：M3U 文件内容读取
- `AppService.AppVersion() → string`：供更新检查比对；`debug.ReadBuildInfo()` 读 module 版本，开发构建返回 `0.1.0`（ldflags `-X main.version` 注入留给发布期）
- `DialogService.OpenFile() → path|null`：`application.OpenFileDialog`
- `OpenerService.OpenUrl(url) → error`：`application.OpenURL`

### 窗口与单实例
- `Frameless: true` + `StartState: maximised` + `MinWidth: 720, MinHeight: 520`
- 标题栏三键：`@wailsio/runtime` 的 `WindowMinimise`/`WindowToggleMaximise`/`WindowClose`
- `isMaximized` + 尺寸变化监听：优先 runtime 内置 API；若缺失，用 Go `WindowService` 轮询 + 事件推送兜底（实施时查 runtime API 再定）
- 单实例：`application.Options.SingleInstanceLock`，二次启动聚焦已有窗口

## 前端改造清单

**复制**：`src/`、`public/`、`index.html`、`tsconfig.json` 原样搬入 `frontend/`。

**删除**：
- `src/db/index.ts`（SQL 移入 Go）
- 全部 `*.test.ts`、vitest 配置、`src/assets/vue.svg`

**依赖**（`frontend/package.json`）：
- 去掉：`@tauri-apps/api`、`plugin-dialog`、`plugin-opener`、`plugin-sql`、`vitest`、`happy-dom`、`@vue/test-utils`
- 加上：`@wailsio/runtime`
- 其余版本沿用旧项目锁定版本（vite 6 / vue 3.5 / tailwind 4.3 等）

**import 替换（8 个业务文件）**：

| 文件 | 旧调用 | 新调用 |
|---|---|---|
| `api/xtreamApi.ts` | `invoke("http_request")` | `HttpService().HttpRequest(...)` |
| `api/proxyImage.ts` | `invoke("http_image")` | `HttpService().HttpImage(...)` |
| `composables/useUpdateCheck.ts` | `invoke("app_version")` + `invoke("http_request")` | `AppService().AppVersion()` + HttpService |
| `stores/liveStore.ts` | invoke + SQL | LiveService 方法 |
| `stores/vodStore.ts` | SQL | VodService 方法 |
| `stores/seriesStore.ts` | SQL | SeriesService 方法 |
| `stores/syncStore.ts` | SQL | 对应 service 方法 |
| `stores/progressStore.ts` | SQL | FavoritesService/ProgressService 方法 |
| `stores/sourceStore.ts` | SQL | SourcesService 方法 |
| `components/TitleBar.vue` | `getCurrentWindow()` | runtime Window* 函数 |
| `components/ArtPlayerView.vue` | 全屏 workaround + import | 删除 import 与 workaround 块，其余不动（全屏用 artplayer 内置 `fullscreen: true`） |
| `components/UpdateChecker.vue` / `views/SettingsView.vue` | `openUrl` | `OpenerService().OpenUrl(...)` |
| `components/settings/SourceForm.vue` | `open()` 对话框 | `DialogService().OpenFile()` |

**vite.config.ts**：删 `TAURI_DEV_HOST` 相关，加 `base: './'`。

## 构建与运行

- 开发：`wails3 dev`（自动起 vite dev server + 热更新）
- 绑定：`wails3 generate bindings` → `frontend/bindings/`，service 变更后必须重跑
- 构建：`wails3 build`（先 `pnpm build` = vue-tsc + vite build → `frontend/dist`，再 `//go:embed all:frontend/dist` 进二进制）
- Taskfile.yml 补 `bindings`、`build` 任务

## 错误处理

wails 绑定失败 = Promise reject，与 Tauri `invoke` reject 一致。前端现有 `catch`、`errors.ts` 错误映射（AuthError/NetworkError）、toast 提示零改动。Go 侧错误消息风格对齐（如 `HTTP 404`）。

## 成功标准（对等验收清单）

1. 启动：无边框、最大化、最小尺寸 720×520、单实例
2. 源管理：Xtream 源 CRUD、激活切换、M3U 文件选择 + 读取导入
3. 直播：分类/频道列表、EPG 时间轴、播放（hls/mpegts/rtmp）
4. 点播/剧集：列表、详情、季集、进度续播
5. 收藏/历史：增删、清空
6. 搜索、多语言、主题
7. 检查更新：版本比对 + 浏览器打开 release 页
8. 图片代理缓存、API 请求缓存行为对等
9. 数据持久化：重启后源/收藏/进度不丢

## 风险

- wails v3 是 beta：个别 runtime API（窗口事件监听）可能缺失 → WindowService 兜底
- `vue-tsc` 对绑定生成类型可能报严格性错误 → 类型断言按需放宽
- modernc sqlite 与旧版 SQL 语法兼容性 → 迁移逻辑原样移植，dev 阶段验证 PRAGMA/ALTER TABLE

## 范围外

- 前端测试迁移（删除）
- 播放器全屏定制（不做）
- 旧 Tauri 数据继承（全新开始）
