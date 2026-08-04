# WowIPTV Tauri → Wails v3 迁移实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 WowIPTVDesktop（Tauri 2 + Vue3）全量对等迁移到 WowIPTVDesktopGo（Wails v3 beta + Go 1.25），SQL 数据访问层移入 Go，前端业务代码尽量不动。

**Architecture:** 前端 Vue 应用整体复制到 `frontend/`，`@tauri-apps/*` 调用点（8 个文件）改为直接调用 `wails3 generate bindings` 生成的 TS 绑定。Go 侧 `internal/db/`（modernc.org/sqlite，建表/迁移/仓储）与 `internal/services/`（绑定服务薄壳：Http/File/App/Dialog/Opener/Window + 6 个数据服务）。

**Tech Stack:** Go 1.25、wails3 v3.0.0-beta.3、modernc.org/sqlite、Vue 3.5 + Vite 6 + TS 5.6、@wailsio/runtime。

## Global Constraints

- Go module 名：`wowiptvdesktop`（go.mod 首行 `module wowiptvdesktop`）
- 应用显示名/窗口标题：`WowIPTV`；窗口 `Frameless: true`、start maximised、min 720×520
- SQLite 仅用 `modernc.org/sqlite`（禁止 CGO 依赖）；DB 文件 `xdg.DataFile("WowIPTV/wowiptv.db")`；`SetMaxOpenConns(1)`
- **frontend/src 内不得出现 SQL 字符串**；`src/db/index.ts` 删除
- 前端依赖版本沿用旧项目锁定的版本（vue 3.5.x、vite 6.x、tailwind 4.3.x、naive-ui 2.44.x、artplayer 5.4.x），**不升级**
- 不迁移 vitest：删除全部 `*.test.ts`、`vitest.config.ts`，package.json 移除 vitest/happy-dom/@vue/test-utils
- 播放器全屏不做定制：ArtPlayerView.vue 仅删 `getCurrentWindow` import 与 tao#1087 workaround 块
- Go 方法名/字段名用 camelCase（`HttpRequest`、`ReplaceLiveStreams`、`isActive`…）；字段 JSON tag camelCase
- 错误消息风格与 Rust 一致：`HTTP <status>`、网络错误 `e.Error()` 原文
- 数据库全部写操作（DELETE+INSERT 组）放单个事务
- 每次任务末尾 commit

---

### Task 1: 项目改名 + main.go 骨架（窗口/单实例/服务注册位）

**Files:**
- Modify: `go.mod`（module 行）
- Modify: `main.go`（全量重写）
- Delete: `greetservice.go`
- Create: `internal/services/.gitkeep`（目录占位，Task 2 起填充）

**Interfaces:**
- Consumes: 无
- Produces: `main.go` 注册服务列表骨架（空 Services 数组，Task 2-9 逐个加入）；窗口配置常量

- [ ] **Step 1: go.mod 改名 + 拉依赖**

```bash
# 在项目根执行
(Get-Content go.mod) -replace '^module changeme', 'module wowiptvdesktop' | Set-Content go.mod
go get modernc.org/sqlite@latest
go mod tidy
```

- [ ] **Step 2: 删除 GreetService**

```bash
Remove-Item greetservice.go
```

- [ ] **Step 3: 重写 main.go**

```go
package main

import (
	"embed"
	"log"

	"github.com/adrg/xdg"
	"github.com/wailsapp/wails/v3/pkg/application"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	_ = xdg.DataFile // ensure xdg dep used; removed in Task 4

	app := application.New(application.Options{
		Name:        "WowIPTV",
		Description: "WowIPTV Desktop (Wails v3)",
		Services:    []application.Service{},
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
		},
		SingleInstanceLock: &application.SingleInstanceLockOptions{},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: true,
		},
	})

	app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:      "WowIPTV",
		Width:      1280,
		Height:     800,
		MinWidth:   720,
		MinHeight:  520,
		Frameless:  true,
		StartState: application.WindowStateMaximised,
		BackgroundColour: application.NewRGB(6, 7, 15),
		URL: "/",
	})

	err := app.Run()
	if err != nil {
		log.Fatal(err)
	}
}
```

- [ ] **Step 4: 验证编译**

Run: `go build ./...`
Expected: 成功，无输出。（若 `SingleInstanceLock` 或 `WindowStateMaximised` 标识不存在，查 `C:\Users\JackLeo\go\pkg\mod\github.com\wailsapp\wails\v3@v3.0.0-beta.3\pkg\application\` 下的 options.go/window options 确认实际名称，改用实际名称。）

- [ ] **Step 5: 验证绑定生成命令可用**

Run: `wails3 generate bindings -clean`
Expected: 生成 `frontend/bindings/`（可能为空或含 runtime 模型），无报错。删除生成的临时文件：`Remove-Item -Recurse frontend/bindings -ErrorAction SilentlyContinue`（Task 11 正式生成）。

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "chore: rename module to wowiptvdesktop, wails v3 window skeleton"
```

---

### Task 2: HttpService（http_request/http_image + 缓存，对等移植 http.rs）

**Files:**
- Create: `internal/services/http_service.go`
- Create: `internal/services/http_service_test.go`
- Modify: `main.go`（注册 HttpService）

**Interfaces:**
- Consumes: 无
- Produces: `HttpService` 类型，绑定方法 `HttpRequest(url string, query map[string]string, timeoutMs int64, method string) (HttpResponse, error)`、`HttpImage(url string) (ImageResponse, error)`；`HttpResponse{ok,status,body,contentType}`、`ImageResponse{base64,mime}`

- [ ] **Step 1: 写实现 http_service.go**

```go
package services

import (
	"encoding/base64"
	"io"
	"net/http"
	"sort"
	"strings"
	"sync"
	"time"
)

type HttpResponse struct {
	Ok          bool   `json:"ok"`
	Status      int    `json:"status"`
	Body        string `json:"body"`
	ContentType string `json:"contentType"`
}

type ImageResponse struct {
	Base64 string `json:"base64"`
	Mime   string `json:"mime"`
}

type cacheEntry struct {
	created     time.Time
	body        []byte
	contentType string
}

type HttpService struct {
	mu        sync.Mutex
	cache     map[uint64]cacheEntry
	maxAge    time.Duration // http_request 缓存 TTL
	imageAge  time.Duration // http_image 缓存 TTL
	maxAgeOverride map[string]time.Duration // 测试用：按 key 前缀覆盖
}

func NewHttpService() *HttpService {
	return &HttpService{
		cache:  make(map[uint64]cacheEntry),
		maxAge: 300 * time.Second,
		imageAge: 3600 * time.Second,
	}
}

func (h *HttpService) cacheKey(s string) uint64 {
	var d [32]byte
	// 简化：fnv64a（Go 标准库 hash/fnv），Rust 用 sha256 前 8 字节，缓存 key 不跨进程，算法无所谓
	// 实现：sum := fnv.New64a(); sum.Write([]byte(s)); return sum.Sum64()
}

func (h *HttpService) cacheGet(key uint64, maxAge time.Duration) ([]byte, string, bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	e, ok := h.cache[key]
	if !ok || time.Since(e.created) > maxAge {
		return nil, "", false
	}
	return e.body, e.contentType, true
}

func (h *HttpService) cachePut(key uint64, body []byte, contentType string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.cache) >= 200 {
		var oldestKey uint64
		var oldest time.Time
		first := true
		for k, e := range h.cache {
			if first || e.created.Before(oldest) {
				oldest, oldestKey, first = e.created, k, false
			}
		}
		delete(h.cache, oldestKey)
	}
	h.cache[key] = cacheEntry{created: time.Now(), body: body, contentType: contentType}
}

// buildURL：query 按键名排序 + 与 Rust 逐字节一致的 urlencode（保留 A-Z a-z 0-9 - _ . ~，其余 %XX 大写，空格 %20）
func buildURL(base string, query map[string]string) string {
	if len(query) == 0 {
		return base
	}
	keys := make([]string, 0, len(query))
	for k := range query {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	var parts []string
	for _, k := range keys {
		parts = append(parts, k+"="+urlencode(query[k]))
	}
	sep := "?"
	if strings.Contains(base, "?") {
		sep = "&"
	}
	return base + sep + strings.Join(parts, "&")
}

func urlencode(s string) string {
	const hex = "0123456789ABCDEF"
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		c := s[i]
		switch {
		case c >= 'a' && c <= 'z', c >= 'A' && c <= 'Z', c >= '0' && c <= '9',
			c == '-', c == '_', c == '.', c == '~':
			b.WriteByte(c)
		default:
			b.WriteByte('%')
			b.WriteByte(hex[c>>4])
			b.WriteByte(hex[c&0xF])
		}
	}
	return b.String()
}

func (h *HttpService) HttpRequest(url string, query map[string]string, timeoutMs int64, method string) (HttpResponse, error) {
	full := buildURL(url, query)
	key := h.cacheKey(full)
	if body, ct, ok := h.cacheGet(key, h.maxAge); ok {
		return HttpResponse{Ok: true, Status: 200, Body: string(body), ContentType: ct}, nil
	}
	timeout := 30 * time.Second
	if timeoutMs > 0 {
		timeout = time.Duration(timeoutMs) * time.Millisecond
	}
	client := &http.Client{Timeout: timeout}
	req, err := http.NewRequest(http.MethodGet, full, nil)
	if err != nil {
		return HttpResponse{}, err
	}
	req.Header.Set("User-Agent", "WowIPTV/0.1")
	resp, err := client.Do(req)
	if err != nil {
		return HttpResponse{}, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return HttpResponse{}, err
	}
	ct := resp.Header.Get("Content-Type")
	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		h.cachePut(key, body, ct)
	}
	return HttpResponse{
		Ok:          resp.StatusCode >= 200 && resp.StatusCode < 300,
		Status:      resp.StatusCode,
		Body:        string(body),
		ContentType: ct,
	}, nil
}

func (h *HttpService) HttpImage(url string) (ImageResponse, error) {
	key := h.cacheKey("img:" + url)
	if body, ct, ok := h.cacheGet(key, h.imageAge); ok {
		return ImageResponse{Base64: base64.StdEncoding.EncodeToString(body), Mime: ct}, nil
	}
	client := &http.Client{Timeout: 20 * time.Second}
	req, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		return ImageResponse{}, err
	}
	req.Header.Set("User-Agent", "WowIPTV/0.1")
	resp, err := client.Do(req)
	if err != nil {
		return ImageResponse{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return ImageResponse{}, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return ImageResponse{}, err
	}
	ct := resp.Header.Get("Content-Type")
	if ct == "" {
		ct = "image/jpeg"
	}
	h.cachePut(key, body, ct)
	return ImageResponse{Base64: base64.StdEncoding.EncodeToString(body), Mime: ct}, nil
}
```

- [ ] **Step 2: 写测试 http_service_test.go**

```go
package services

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestBuildURL(t *testing.T) {
	got := buildURL("http://h/player_api.php", map[string]string{"username": "a b", "password": "p%q"})
	want := "http://h/player_api.php?password=p%25q&username=a%20b"
	if got != want {
		t.Fatalf("got %q want %q", got, want)
	}
	if buildURL("http://h?x=1", map[string]string{"y": "2"}) != "http://h?x=1&y=2" {
		t.Fatal("existing query sep must be &")
	}
}

func TestHttpRequestCacheHit(t *testing.T) {
	var calls int
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"ok":true}`))
	}))
	defer srv.Close()
	h := NewHttpService()
	r1, err := h.HttpRequest(srv.URL, nil, 5000, "GET")
	if err != nil || !r1.Ok || r1.Body != `{"ok":true}` {
		t.Fatalf("first call failed: %+v %v", r1, err)
	}
	r2, err := h.HttpRequest(srv.URL, nil, 5000, "GET")
	if err != nil || r2.Body != r1.Body {
		t.Fatalf("second call failed: %+v %v", r2, err)
	}
	if calls != 1 {
		t.Fatalf("expected 1 server call, got %d", calls)
	}
}

func TestHttpRequestCacheExpiry(t *testing.T) {
	var calls int
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { calls++ }))
	defer srv.Close()
	h := NewHttpService()
	h.maxAge = 10 * time.Millisecond
	if _, err := h.HttpRequest(srv.URL, nil, 5000, "GET"); err != nil {
		t.Fatal(err)
	}
	time.Sleep(20 * time.Millisecond)
	if _, err := h.HttpRequest(srv.URL, nil, 5000, "GET"); err != nil {
		t.Fatal(err)
	}
	if calls != 2 {
		t.Fatalf("expected 2 server calls after expiry, got %d", calls)
	}
}

func TestHttpImageNon2xx(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "nope", http.StatusNotFound)
	}))
	defer srv.Close()
	h := NewHttpService()
	_, err := h.HttpImage(srv.URL)
	if err == nil || !strings.Contains(err.Error(), "HTTP 404") {
		t.Fatalf("expected HTTP 404 error, got %v", err)
	}
}

func TestHttpImageBase64(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "image/png")
		w.Write([]byte{0x89, 0x50, 0x4E, 0x47})
	}))
	defer srv.Close()
	h := NewHttpService()
	img, err := h.HttpImage(srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	if img.Mime != "image/png" || img.Base64 != "iVBORw0KG" {
		t.Fatalf("got %+v", img)
	}
}
```

- [ ] **Step 3: 运行测试**

Run: `go test ./internal/services/ -run TestBuildURL -v && go test ./internal/services/`
Expected: 全部 PASS。（`cacheKey` 用 fnv64a 实现后补齐 Step 1 代码。）

- [ ] **Step 4: 注册服务到 main.go**

```go
import "wowiptvdesktop/internal/services"
...
Services: []application.Service{
	application.NewService(services.NewHttpService()),
},
```

- [ ] **Step 5: 编译 + commit**

Run: `go build ./...`
Expected: 成功。
```bash
git add -A
git commit -m "feat: http service with cache (tauri http.rs port)"
```

---

### Task 3: 简单服务（File/App/Dialog/Opener/Window）

**Files:**
- Create: `internal/services/file_service.go`
- Create: `internal/services/app_service.go`
- Create: `internal/services/dialog_service.go`
- Create: `internal/services/opener_service.go`
- Create: `internal/services/window_service.go`
- Modify: `main.go`（注册 5 个服务 + WindowService resize 事件）

**Interfaces:**
- Consumes: `application.App`（main 传入）
- Produces:
  - `FileService.ReadFile(path string) (string, error)`
  - `AppService.AppVersion() (string, error)` — dev 构建返回 `"0.1.0"`
  - `DialogService.OpenFile() (string, error)` — 取消返回 `""`
  - `OpenerService.OpenUrl(url string) error`
  - `WindowService.IsMaximised() (bool, error)`、`ToggleMaximise() error`、`Minimise() error`、`Close() error`
  - 事件 `window:resize`（bool，前端监听）

- [ ] **Step 1: 写 file_service.go + app_service.go**

```go
// file_service.go
package services

import "os"

type FileService struct{}

func (f *FileService) ReadFile(path string) (string, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	return string(b), nil
}

// app_service.go
package services

import "runtime/debug"

type AppService struct{}

func (a *AppService) AppVersion() (string, error) {
	bi, ok := debug.ReadBuildInfo()
	if !ok || bi.Main.Version == "" || bi.Main.Version == "(devel)" {
		return "0.1.0", nil
	}
	return bi.Main.Version, nil
}
```

- [ ] **Step 2: 写 dialog_service.go + opener_service.go**

```go
package services

import "github.com/wailsapp/wails/v3/pkg/application"

type DialogService struct{}

func (d *DialogService) OpenFile() (string, error) {
	path, err := application.OpenFileDialog(&application.OpenFileDialogOptions{
		Title: "Import M3U Playlist",
		Filters: []application.FileFilter{
			{DisplayName: "M3U Playlist", Pattern: "*.m3u;*.m3u8;*.txt"},
		},
	}).Prompter()
	if err != nil {
		return "", err
	}
	return path, nil
}

type OpenerService struct{}

func (o *OpenerService) OpenUrl(url string) error {
	return application.OpenURL(url)
}
```

注：v3 beta 的 dialog API 命名可能不同（`OpenFileDialog`/`Prompter`/`FileFilter` 字段）。若编译报错，打开 `v3@v3.0.0-beta.3/pkg/application/dialog*.go` 与 `webview_window*.go` 确认实际签名（`Pattern` vs `Extensions`、`Prompter()` 返回值形态），按实际 API 调整，保持对外绑定签名不变。

- [ ] **Step 3: 写 window_service.go**

```go
package services

import "github.com/wailsapp/wails/v3/pkg/application"

type WindowService struct {
	App *application.App
}

func (w *WindowService) IsMaximised() (bool, error) {
	return w.App.Window().IsMaximised()
}

func (w *WindowService) ToggleMaximise() error {
	return w.App.Window().ToggleMaximise()
}

func (w *WindowService) Minimise() error {
	return w.App.Window().Minimise()
}

func (w *WindowService) Close() error {
	return w.App.Window().Close()
}
```

- [ ] **Step 4: main.go 注册 + resize 事件推送**

```go
winSvc := services.NewWindowService() // 若用结构体直接注册：&services.WindowService{App: app}
...
Services: []application.Service{
	application.NewService(services.NewHttpService()),
	application.NewService(&services.FileService{}),
	application.NewService(&services.AppService{}),
	application.NewService(&services.DialogService{}),
	application.NewService(&services.OpenerService{}),
	application.NewService(winSvc),
},
...
// 创建窗口后注册 resize 监听（v3 API 名以实际为准：OnResize/OnResized 二选一，编译验证）
app.Window().OnResize(func() {
	max, _ := app.Window().IsMaximised()
	app.Event.Emit("window:resize", max)
})
```

- [ ] **Step 5: 编译验证 + 冒烟**

Run: `go build ./... && wails3 generate bindings -clean && Get-ChildItem frontend/bindings -Recurse -Filter *.ts | Select-Object FullName`
Expected: 编译通过；bindings 目录生成含 `HttpService.ts`、`WindowService.ts` 等（记录生成路径与调用形态，Task 11 用）。
冒烟：`task dev`（taskfile dev）——应用应无边框最大化启动，能关掉。若 dev 起不来先 `go build` 已验证，跳过冒烟不阻塞。

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: file/app/dialog/opener/window services + resize event"
```

---

### Task 4: 数据库初始化（modernc + 建表 + 迁移）

**Files:**
- Create: `internal/db/database.go`
- Create: `internal/db/database_test.go`
- Modify: `main.go`（open DB，Task 5 起注入）

**Interfaces:**
- Consumes: 无
- Produces: `db.Open() (*DB, error)`（xdg 路径）、`db.OpenAt(path string) (*DB, error)`（测试用）；`DB` 类型带 `conn *sql.DB`（Task 5-9 在 `db` 包内加方法）；16 表 schema 与迁移逻辑

- [ ] **Step 1: 写 database.go（schema 从 src/db/index.ts 原样移植）**

```go
package db

import (
	"database/sql"
	"fmt"
	"os"
	"path/filepath"

	_ "modernc.org/sqlite"
	"github.com/adrg/xdg"
)

type DB struct {
	conn *sql.DB
}

func Open() (*DB, error) {
	path, err := xdg.DataFile("WowIPTV/wowiptv.db")
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, err
	}
	return OpenAt(path)
}

func OpenAt(path string) (*DB, error) {
	conn, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, err
	}
	conn.SetMaxOpenConns(1)
	d := &DB{conn: conn}
	if err := d.migrate(); err != nil {
		conn.Close()
		return nil, err
	}
	return d, nil
}

const schema = `
CREATE TABLE IF NOT EXISTS sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  server_url TEXT NOT NULL,
  username TEXT NOT NULL,
  password TEXT NOT NULL,
  type TEXT DEFAULT 'xtream',
  is_active INTEGER DEFAULT 0,
  m3u_content TEXT
);
CREATE TABLE IF NOT EXISTS live_categories (
  category_id TEXT, source_id INTEGER, name TEXT, parent_id INTEGER DEFAULT 0,
  PRIMARY KEY (category_id, source_id)
);
CREATE TABLE IF NOT EXISTS live_streams (
  stream_id INTEGER, source_id INTEGER, name TEXT,
  stream_icon TEXT, epg_channel_id TEXT, category_id TEXT,
  tv_archive INTEGER, m3u_url TEXT, added TEXT,
  PRIMARY KEY (stream_id, source_id)
);
CREATE TABLE IF NOT EXISTS vod_categories (
  category_id TEXT, source_id INTEGER, name TEXT, parent_id INTEGER DEFAULT 0,
  PRIMARY KEY (category_id, source_id)
);
CREATE TABLE IF NOT EXISTS vod_streams (
  stream_id INTEGER, source_id INTEGER, name TEXT,
  stream_icon TEXT, rating TEXT, category_id TEXT, container_extension TEXT, added TEXT,
  PRIMARY KEY (stream_id, source_id)
);
CREATE TABLE IF NOT EXISTS vod_infos (
  vod_id INTEGER PRIMARY KEY, name TEXT, cover TEXT, backdrop TEXT,
  genre TEXT, plot TEXT, cast TEXT, rating TEXT, director TEXT,
  releasedate TEXT, duration_secs INTEGER
);
CREATE TABLE IF NOT EXISTS series_categories (
  category_id TEXT, source_id INTEGER, name TEXT, parent_id INTEGER DEFAULT 0,
  PRIMARY KEY (category_id, source_id)
);
CREATE TABLE IF NOT EXISTS series_items (
  series_id INTEGER, source_id INTEGER, name TEXT, cover TEXT, plot TEXT, cast TEXT,
  director TEXT, genre TEXT, release_date TEXT, rating TEXT, category_id TEXT, added TEXT,
  PRIMARY KEY (series_id, source_id)
);
CREATE TABLE IF NOT EXISTS user_info (
  source_id INTEGER PRIMARY KEY,
  username TEXT, exp_date TEXT, max_connections TEXT, active_cons TEXT,
  status TEXT, auth INTEGER, created_at TEXT
);
CREATE TABLE IF NOT EXISTS series_info (
  series_id INTEGER PRIMARY KEY, name TEXT, plot TEXT, cast TEXT, director TEXT,
  genre TEXT, release_date TEXT, rating TEXT, cover TEXT
);
CREATE TABLE IF NOT EXISTS seasons (
  series_id INTEGER, season_number INTEGER, name TEXT, episode_count INTEGER,
  PRIMARY KEY (series_id, season_number)
);
CREATE TABLE IF NOT EXISTS episodes (
  series_id INTEGER, season_number INTEGER, id TEXT, episode_num TEXT,
  title TEXT, container_extension TEXT,
  PRIMARY KEY (series_id, id)
);
CREATE TABLE IF NOT EXISTS epg_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stream_id INTEGER, epg_id TEXT, title TEXT, description TEXT,
  start_timestamp INTEGER, stop_timestamp INTEGER, now_playing INTEGER, source_id INTEGER
);
CREATE TABLE IF NOT EXISTS favorite_streams (
  stream_id INTEGER, source_id INTEGER, name TEXT, icon_url TEXT, category_id INTEGER,
  PRIMARY KEY (stream_id, source_id)
);
CREATE TABLE IF NOT EXISTS favorite_vods (
  vod_id INTEGER, source_id INTEGER, name TEXT, icon_url TEXT, category_id INTEGER,
  PRIMARY KEY (vod_id, source_id)
);
CREATE TABLE IF NOT EXISTS favorite_series (
  series_id INTEGER, source_id INTEGER, name TEXT, cover_url TEXT, category_id INTEGER,
  PRIMARY KEY (series_id, source_id)
);
CREATE TABLE IF NOT EXISTS watch_progress (
  content_id TEXT, source_id INTEGER, content_type TEXT, name TEXT, icon TEXT,
  position INTEGER, duration INTEGER, last_watched INTEGER,
  PRIMARY KEY (content_id, source_id)
);
`

func (d *DB) migrate() error {
	if _, err := d.conn.Exec(schema); err != nil {
		return fmt.Errorf("create tables: %w", err)
	}
	// 迁移 1：series_items 若缺 source_id 列则重建（旧版行为）
	cols, err := d.tableColumns("series_items")
	if err != nil {
		return err
	}
	if !hasColumn(cols, "source_id") {
		if _, err := d.conn.Exec("DROP TABLE series_items"); err != nil {
			return err
		}
		if _, err := d.conn.Exec(`CREATE TABLE series_items (
			series_id INTEGER, source_id INTEGER, name TEXT, cover TEXT, plot TEXT, cast TEXT,
			director TEXT, genre TEXT, release_date TEXT, rating TEXT, category_id TEXT,
			PRIMARY KEY (series_id, source_id)
		)`); err != nil {
			return err
		}
	}
	// 迁移 2：live_streams / vod_streams / series_items 缺 added 列则加
	for _, table := range []string{"live_streams", "vod_streams", "series_items"} {
		cols, err := d.tableColumns(table)
		if err != nil {
			return err
		}
		if !hasColumn(cols, "added") {
			if _, err := d.conn.Exec(fmt.Sprintf("ALTER TABLE %s ADD COLUMN added TEXT", table)); err != nil {
				return err
			}
		}
	}
	// 迁移 3：sources 缺 m3u_content 列则加
	cols, err = d.tableColumns("sources")
	if err != nil {
		return err
	}
	if !hasColumn(cols, "m3u_content") {
		if _, err := d.conn.Exec("ALTER TABLE sources ADD COLUMN m3u_content TEXT"); err != nil {
			return err
		}
	}
	return nil
}

func (d *DB) tableColumns(table string) ([]string, error) {
	rows, err := d.conn.Query(fmt.Sprintf("PRAGMA table_info(%s)", table))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var cid int
		var name, ctype string
		var notnull, pk int
		var dflt sql.NullString
		if err := rows.Scan(&cid, &name, &ctype, &notnull, &dflt, &pk); err != nil {
			return nil, err
		}
		out = append(out, name)
	}
	return out, rows.Err()
}

func hasColumn(cols []string, name string) bool {
	for _, c := range cols {
		if c == name {
			return true
		}
	}
	return false
}
```

- [ ] **Step 2: 写 database_test.go**

```go
package db

import (
	"path/filepath"
	"testing"
)

func TestOpenCreatesTables(t *testing.T) {
	d, err := OpenAt(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer d.conn.Close()
	var n int
	if err := d.conn.QueryRow("SELECT COUNT(*) FROM sqlite_master WHERE type='table'").Scan(&n); err != nil {
		t.Fatal(err)
	}
	if n != 16 {
		t.Fatalf("expected 16 tables, got %d", n)
	}
}

func TestMigrateAddsColumns(t *testing.T) {
	// 模拟旧库：先建不带 added/m3u_content 的旧结构
	path := filepath.Join(t.TempDir(), "old.db")
	d, err := OpenAt(path)
	if err != nil {
		t.Fatal(err)
	}
	d.conn.Exec("ALTER TABLE live_streams DROP COLUMN added")
	d.conn.Exec("ALTER TABLE sources DROP COLUMN m3u_content")
	d.conn.Close()
	// 重新打开应重新补列
	d2, err := OpenAt(path)
	if err != nil {
		t.Fatal(err)
	}
	defer d2.conn.Close()
	cols, err := d2.tableColumns("live_streams")
	if err != nil {
		t.Fatal(err)
	}
	if !hasColumn(cols, "added") {
		t.Fatal("added column not re-added")
	}
}
```

- [ ] **Step 3: 运行测试**

Run: `go test ./internal/db/ -v`
Expected: PASS（16 表断言通过；modernc 支持 DROP COLUMN 则迁移测试通过，若报错改用重建表模拟旧库）。

- [ ] **Step 4: main.go 打开 DB（Task 5 起注入服务）**

```go
import "wowiptvdesktop/internal/db"
...
database, err := db.Open()
if err != nil {
	log.Fatal(err)
}
```

- [ ] **Step 5: 编译 + commit**

Run: `go build ./...`
```bash
git add -A
git commit -m "feat: sqlite bootstrap with schema and migrations"
```

---

### Task 5: Sources 仓储 + SourcesService

**Files:**
- Create: `internal/db/sources.go`
- Create: `internal/db/sources_test.go`
- Create: `internal/services/sources_service.go`
- Modify: `main.go`（注册 SourcesService，注入 *db.DB）

**Interfaces:**
- Consumes: `db.DB`（Task 4）
- Produces:
  - `db.ListSources() ([]Source, error)`、`db.CreateSource(in SourceInput) (Source, error)`（库空则 is_active=1）、`db.UpdateSource(id int64, in SourceInput) error`、`db.DeleteSource(id int64) error`（若删除后无激活源且有剩余，激活 id 最小者）、`db.ActivateSource(id int64) error`（清 0 后置 1）
  - `Source{id,name,serverUrl,username,password,type,isActive,m3uContent}`、`SourceInput{name,serverUrl,username,password,type,m3uContent}`
  - `SourcesService.ListSources() ([]db.Source, error)` 等 5 个透传方法

- [ ] **Step 1: 写 sources.go**

```go
package db

import "database/sql"

type Source struct {
	Id         int64   `json:"id"`
	Name       string  `json:"name"`
	ServerUrl  string  `json:"serverUrl"`
	Username   string  `json:"username"`
	Password   string  `json:"password"`
	Type       string  `json:"type"`
	IsActive   int     `json:"isActive"`
	M3uContent *string `json:"m3uContent"`
}

type SourceInput struct {
	Name       string  `json:"name"`
	ServerUrl  string  `json:"serverUrl"`
	Username   string  `json:"username"`
	Password   string  `json:"password"`
	Type       string  `json:"type"`
	M3uContent *string `json:"m3uContent"`
}

func scanSource(row interface{ Scan(...any) error }) (Source, error) {
	var s Source
	err := row.Scan(&s.Id, &s.Name, &s.ServerUrl, &s.Username, &s.Password, &s.Type, &s.IsActive, &s.M3uContent)
	return s, err
}

func (d *DB) ListSources() ([]Source, error) {
	rows, err := d.conn.Query("SELECT id, name, server_url, username, password, type, is_active, m3u_content FROM sources ORDER BY id")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Source
	for rows.Next() {
		s, err := scanSource(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (d *DB) CreateSource(in SourceInput) (Source, error) {
	var count int
	if err := d.conn.QueryRow("SELECT COUNT(*) FROM sources").Scan(&count); err != nil {
		return Source{}, err
	}
	isActive := 0
	if count == 0 {
		isActive = 1
	}
	res, err := d.conn.Exec(
		"INSERT INTO sources (name, server_url, username, password, type, is_active, m3u_content) VALUES (?,?,?,?,?,?,?)",
		in.Name, in.ServerUrl, in.Username, in.Password, in.Type, isActive, in.M3uContent,
	)
	if err != nil {
		return Source{}, err
	}
	id, err := res.LastInsertId()
	if err != nil {
		return Source{}, err
	}
	return Source{
		Id: id, Name: in.Name, ServerUrl: in.ServerUrl, Username: in.Username,
		Password: in.Password, Type: in.Type, IsActive: isActive, M3uContent: in.M3uContent,
	}, nil
}

func (d *DB) UpdateSource(id int64, in SourceInput) error {
	_, err := d.conn.Exec(
		"UPDATE sources SET name=?, server_url=?, username=?, password=?, type=?, m3u_content=? WHERE id=?",
		in.Name, in.ServerUrl, in.Username, in.Password, in.Type, in.M3uContent, id,
	)
	return err
}

func (d *DB) DeleteSource(id int64) error {
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec("DELETE FROM sources WHERE id=?", id); err != nil {
		return err
	}
	var active int
	if err := tx.QueryRow("SELECT COUNT(*) FROM sources WHERE is_active=1").Scan(&active); err != nil {
		return err
	}
	if active == 0 {
		var first int64
		err := tx.QueryRow("SELECT id FROM sources ORDER BY id LIMIT 1").Scan(&first)
		if err == sql.ErrNoRows {
			return tx.Commit()
		}
		if err != nil {
			return err
		}
		if _, err := tx.Exec("UPDATE sources SET is_active=1 WHERE id=?", first); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (d *DB) ActivateSource(id int64) error {
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec("UPDATE sources SET is_active=0"); err != nil {
		return err
	}
	if _, err := tx.Exec("UPDATE sources SET is_active=1 WHERE id=?", id); err != nil {
		return err
	}
	return tx.Commit()
}
```

- [ ] **Step 2: 写 sources_test.go**

```go
package db

import (
	"path/filepath"
	"testing"
)

func newTestDB(t *testing.T) *DB {
	t.Helper()
	d, err := OpenAt(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { d.conn.Close() })
	return d
}

func strPtr(s string) *string { return &s }

func TestSourceCRUD(t *testing.T) {
	d := newTestDB(t)
	s1, err := d.CreateSource(SourceInput{Name: "A", ServerUrl: "http://a", Username: "u", Password: "p", Type: "xtream"})
	if err != nil {
		t.Fatal(err)
	}
	if s1.IsActive != 1 {
		t.Fatalf("first source must be active, got %d", s1.IsActive)
	}
	s2, err := d.CreateSource(SourceInput{Name: "B", ServerUrl: "http://b", Username: "u", Password: "p", Type: "m3u", M3uContent: strPtr("#EXTM3U")})
	if err != nil {
		t.Fatal(err)
	}
	if s2.IsActive != 0 {
		t.Fatalf("second source must be inactive, got %d", s2.IsActive)
	}
	if err := d.ActivateSource(s2.Id); err != nil {
		t.Fatal(err)
	}
	list, err := d.ListSources()
	if err != nil || len(list) != 2 {
		t.Fatalf("list: %v %v", list, err)
	}
	if list[1].IsActive != 1 || list[0].IsActive != 0 {
		t.Fatalf("activation failed: %+v", list)
	}
	if err := d.UpdateSource(s1.Id, SourceInput{Name: "A2", ServerUrl: "http://a2", Username: "u", Password: "p", Type: "xtream"}); err != nil {
		t.Fatal(err)
	}
	if err := d.DeleteSource(s2.Id); err != nil {
		t.Fatal(err)
	}
	list, _ = d.ListSources()
	if len(list) != 1 || list[0].Name != "A2" || list[0].IsActive != 1 {
		t.Fatalf("after delete: %+v", list)
	}
	// 删除激活源后激活转移
	if err := d.DeleteSource(list[0].Id); err != nil {
		t.Fatal(err)
	}
	s3, err := d.CreateSource(SourceInput{Name: "C", ServerUrl: "http://c", Username: "", Password: "", Type: "xtream"})
	if err != nil || s3.IsActive != 1 {
		t.Fatalf("create after empty: %+v %v", s3, err)
	}
}
```

- [ ] **Step 3: 写 sources_service.go + 注册**

```go
package services

import "wowiptvdesktop/internal/db"

type SourcesService struct {
	DB *db.DB
}

func (s *SourcesService) ListSources() ([]db.Source, error)  { return s.DB.ListSources() }
func (s *SourcesService) CreateSource(in db.SourceInput) (db.Source, error) { return s.DB.CreateSource(in) }
func (s *SourcesService) UpdateSource(id int64, in db.SourceInput) error    { return s.DB.UpdateSource(id, in) }
func (s *SourcesService) DeleteSource(id int64) error                       { return s.DB.DeleteSource(id) }
func (s *SourcesService) ActivateSource(id int64) error                     { return s.DB.ActivateSource(id) }
```

main.go：`Services` 数组追加 `application.NewService(&services.SourcesService{DB: database})`。

- [ ] **Step 4: 测试 + 编译**

Run: `go test ./internal/db/ -run TestSourceCRUD -v && go build ./...`
Expected: PASS + 编译成功。

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: sources repository + service"
```

---

### Task 6: Live 仓储（含 EPG）+ LiveService

**Files:**
- Create: `internal/db/live.go`
- Create: `internal/db/live_test.go`
- Create: `internal/services/live_service.go`
- Modify: `main.go`（注册）

**Interfaces:**
- Consumes: `db.DB`
- Produces:
  - 类型 `LiveStream{streamId,name,streamIcon,epgChannelId,categoryId,tvArchive,m3uUrl,added}`（指针字段，json camelCase）、`LiveCategory{categoryId,name,parentId}`、`EpgEntry{streamId,epgId,title,description,startTimestamp,stopTimestamp,nowPlaying}`
  - `db.ReplaceLiveCategories(sourceId int64, cats []LiveCategory) error`（单事务 DELETE+INSERT OR REPLACE）
  - `db.ReplaceLiveStreams(sourceId int64, streams []LiveStream) error`
  - `db.LoadLiveStreams(sourceId int64) ([]LiveStream, error)`
  - `db.LoadLiveCategories(sourceId int64) ([]LiveCategory, error)`
  - `db.ReplaceEpgForStream(sourceId, streamId int64, entries []EpgEntry) error`
  - `db.ReplaceEpgForSource(sourceId int64, entries []EpgEntry) error`
  - `db.LoadEpg(sourceId int64) ([]EpgEntry, error)`（SELECT stream_id, title, description, start_timestamp, stop_timestamp, now_playing —— 与旧查询一致，不含 epg_id）
  - `LiveService` 同名透传

- [ ] **Step 1: 写 live.go**

```go
package db

type LiveStream struct {
	StreamId     int64   `json:"streamId"`
	Name         string  `json:"name"`
	StreamIcon   *string `json:"streamIcon"`
	EpgChannelId *string `json:"epgChannelId"`
	CategoryId   *string `json:"categoryId"`
	TvArchive    *int64  `json:"tvArchive"`
	M3uUrl       *string `json:"m3uUrl"`
	Added        *string `json:"added"`
}

type LiveCategory struct {
	CategoryId string `json:"categoryId"`
	Name       string `json:"name"`
	ParentId   int64  `json:"parentId"`
}

type EpgEntry struct {
	StreamId       int64   `json:"streamId"`
	EpgId          *string `json:"epgId"`
	Title          *string `json:"title"`
	Description    *string `json:"description"`
	StartTimestamp *int64  `json:"startTimestamp"`
	StopTimestamp  *int64  `json:"stopTimestamp"`
	NowPlaying     *int64  `json:"nowPlaying"`
}

func (d *DB) ReplaceLiveCategories(sourceId int64, cats []LiveCategory) error {
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec("DELETE FROM live_categories WHERE source_id=?", sourceId); err != nil {
		return err
	}
	for _, c := range cats {
		if _, err := tx.Exec(
			"INSERT OR REPLACE INTO live_categories (category_id, source_id, name, parent_id) VALUES (?,?,?,?)",
			c.CategoryId, sourceId, c.Name, c.ParentId,
		); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (d *DB) ReplaceLiveStreams(sourceId int64, streams []LiveStream) error {
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec("DELETE FROM live_streams WHERE source_id=?", sourceId); err != nil {
		return err
	}
	for _, s := range streams {
		if _, err := tx.Exec(
			`INSERT OR REPLACE INTO live_streams
			 (stream_id, source_id, name, stream_icon, epg_channel_id, category_id, tv_archive, m3u_url, added)
			 VALUES (?,?,?,?,?,?,?,?,?)`,
			s.StreamId, sourceId, s.Name, s.StreamIcon, s.EpgChannelId, s.CategoryId, s.TvArchive, s.M3uUrl, s.Added,
		); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (d *DB) LoadLiveStreams(sourceId int64) ([]LiveStream, error) {
	rows, err := d.conn.Query(
		"SELECT stream_id, name, stream_icon, epg_channel_id, category_id, tv_archive, m3u_url, added FROM live_streams WHERE source_id=?", sourceId)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []LiveStream
	for rows.Next() {
		var s LiveStream
		if err := rows.Scan(&s.StreamId, &s.Name, &s.StreamIcon, &s.EpgChannelId, &s.CategoryId, &s.TvArchive, &s.M3uUrl, &s.Added); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (d *DB) LoadLiveCategories(sourceId int64) ([]LiveCategory, error) {
	rows, err := d.conn.Query("SELECT category_id, name, parent_id FROM live_categories WHERE source_id=?", sourceId)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []LiveCategory
	for rows.Next() {
		var c LiveCategory
		if err := rows.Scan(&c.CategoryId, &c.Name, &c.ParentId); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (d *DB) ReplaceEpgForStream(sourceId, streamId int64, entries []EpgEntry) error {
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec("DELETE FROM epg_entries WHERE source_id=? AND stream_id=?", sourceId, streamId); err != nil {
		return err
	}
	for _, e := range entries {
		if err := insertEpg(tx, sourceId, e); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (d *DB) ReplaceEpgForSource(sourceId int64, entries []EpgEntry) error {
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec("DELETE FROM epg_entries WHERE source_id=?", sourceId); err != nil {
		return err
	}
	for _, e := range entries {
		if err := insertEpg(tx, sourceId, e); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func insertEpg(tx *sql.Tx, sourceId int64, e EpgEntry) error {
	_, err := tx.Exec(
		`INSERT OR REPLACE INTO epg_entries
		 (stream_id, epg_id, title, description, start_timestamp, stop_timestamp, now_playing, source_id)
		 VALUES (?,?,?,?,?,?,?,?)`,
		e.StreamId, e.EpgId, e.Title, e.Description, e.StartTimestamp, e.StopTimestamp, e.NowPlaying, sourceId,
	)
	return err
}

func (d *DB) LoadEpg(sourceId int64) ([]EpgEntry, error) {
	rows, err := d.conn.Query(
		"SELECT stream_id, title, description, start_timestamp, stop_timestamp, now_playing FROM epg_entries WHERE source_id=?", sourceId)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []EpgEntry
	for rows.Next() {
		var e EpgEntry
		if err := rows.Scan(&e.StreamId, &e.Title, &e.Description, &e.StartTimestamp, &e.StopTimestamp, &e.NowPlaying); err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}
```

- [ ] **Step 2: 写 live_test.go**

```go
package db

import "testing"

func TestLiveReplaceAndLoad(t *testing.T) {
	d := newTestDB(t)
	cats := []LiveCategory{{CategoryId: "1", Name: "News", ParentId: 0}, {CategoryId: "2", Name: "Sport", ParentId: 0}}
	if err := d.ReplaceLiveCategories(7, cats); err != nil {
		t.Fatal(err)
	}
	streams := []LiveStream{
		{StreamId: 101, Name: "CNN", CategoryId: strPtr("1"), TvArchive: int64Ptr(0)},
		{StreamId: 102, Name: "ESPN", CategoryId: strPtr("2")},
	}
	if err := d.ReplaceLiveStreams(7, streams); err != nil {
		t.Fatal(err)
	}
	// 覆盖写
	streams[0].Name = "CNN2"
	if err := d.ReplaceLiveStreams(7, streams); err != nil {
		t.Fatal(err)
	}
	got, err := d.LoadLiveStreams(7)
	if err != nil || len(got) != 2 {
		t.Fatalf("streams: %+v %v", got, err)
	}
	if got[0].Name != "CNN2" {
		t.Fatalf("replace failed: %+v", got[0])
	}
	catsGot, err := d.LoadLiveCategories(7)
	if err != nil || len(catsGot) != 2 || catsGot[1].Name != "Sport" {
		t.Fatalf("cats: %+v %v", catsGot, err)
	}
	// 换 source 隔离
	other, _ := d.LoadLiveStreams(8)
	if len(other) != 0 {
		t.Fatal("source isolation broken")
	}
}

func TestEpg(t *testing.T) {
	d := newTestDB(t)
	entries := []EpgEntry{
		{StreamId: 101, Title: strPtr("News at 8"), StartTimestamp: int64Ptr(1000), StopTimestamp: int64Ptr(2000)},
		{StreamId: 101, Title: strPtr("News at 9"), StartTimestamp: int64Ptr(2000), StopTimestamp: int64Ptr(3000)},
	}
	if err := d.ReplaceEpgForStream(7, 101, entries); err != nil {
		t.Fatal(err)
	}
	got, err := d.LoadEpg(7)
	if err != nil || len(got) != 2 {
		t.Fatalf("epg: %+v %v", got, err)
	}
	// 覆盖
	entries[0].Title = strPtr("Breaking")
	if err := d.ReplaceEpgForStream(7, 101, entries); err != nil {
		t.Fatal(err)
	}
	got, _ = d.LoadEpg(7)
	if *got[0].Title != "Breaking" || len(got) != 2 {
		t.Fatalf("epg replace: %+v", got)
	}
	// ReplaceEpgForSource 全清
	if err := d.ReplaceEpgForSource(7, entries); err != nil {
		t.Fatal(err)
	}
	got, _ = d.LoadEpg(7)
	if len(got) != 2 {
		t.Fatalf("epg source replace: %+v", got)
	}
}

func int64Ptr(v int64) *int64 { return &v }
```

- [ ] **Step 3: live_service.go 透传 + main.go 注册**

```go
package services

import "wowiptvdesktop/internal/db"

type LiveService struct{ DB *db.DB }

func (s *LiveService) ReplaceLiveCategories(sourceId int64, cats []db.LiveCategory) error { return s.DB.ReplaceLiveCategories(sourceId, cats) }
func (s *LiveService) ReplaceLiveStreams(sourceId int64, streams []db.LiveStream) error   { return s.DB.ReplaceLiveStreams(sourceId, streams) }
func (s *LiveService) LoadLiveStreams(sourceId int64) ([]db.LiveStream, error)            { return s.DB.LoadLiveStreams(sourceId) }
func (s *LiveService) LoadLiveCategories(sourceId int64) ([]db.LiveCategory, error)       { return s.DB.LoadLiveCategories(sourceId) }
func (s *LiveService) ReplaceEpgForStream(sourceId, streamId int64, entries []db.EpgEntry) error { return s.DB.ReplaceEpgForStream(sourceId, streamId, entries) }
func (s *LiveService) ReplaceEpgForSource(sourceId int64, entries []db.EpgEntry) error    { return s.DB.ReplaceEpgForSource(sourceId, entries) }
func (s *LiveService) LoadEpg(sourceId int64) ([]db.EpgEntry, error)                      { return s.DB.LoadEpg(sourceId) }
```

- [ ] **Step 4: 测试 + 编译 + commit**

Run: `go test ./internal/db/ && go build ./...`
```bash
git add -A
git commit -m "feat: live streams/categories/epg repository + service"
```

---

### Task 7: Vod 仓储 + VodService

**Files:**
- Create: `internal/db/vod.go`、`internal/db/vod_test.go`、`internal/services/vod_service.go`
- Modify: `main.go`

**Interfaces:**
- Produces: `VodStream{streamId,name,streamIcon,rating,categoryId,containerExtension,added}`、`VodCategory{categoryId,name,parentId}`；`db.ReplaceVodCategories`、`db.ReplaceVodStreams`、`db.LoadVodStreams`、`db.LoadVodCategories`；`VodService` 透传

- [ ] **Step 1: 写 vod.go（模式同 Task 6 live.go，SQL 从 src/stores/vodStore.ts 移植）**

```go
package db

type VodStream struct {
	StreamId          int64   `json:"streamId"`
	Name              string  `json:"name"`
	StreamIcon        *string `json:"streamIcon"`
	Rating            *string `json:"rating"`
	CategoryId        *string `json:"categoryId"`
	ContainerExtension *string `json:"containerExtension"`
	Added             *string `json:"added"`
}

type VodCategory struct {
	CategoryId string `json:"categoryId"`
	Name       string `json:"name"`
	ParentId   int64  `json:"parentId"`
}

func (d *DB) ReplaceVodCategories(sourceId int64, cats []VodCategory) error {
	// DELETE FROM vod_categories WHERE source_id=? + INSERT OR REPLACE INTO vod_categories (category_id, source_id, name, parent_id) VALUES (?,?,?,?)
}
func (d *DB) ReplaceVodStreams(sourceId int64, streams []VodStream) error {
	// DELETE FROM vod_streams WHERE source_id=? + INSERT OR REPLACE INTO vod_streams (stream_id, source_id, name, stream_icon, rating, category_id, container_extension, added) VALUES (?,?,?,?,?,?,?,?)
}
func (d *DB) LoadVodStreams(sourceId int64) ([]VodStream, error) {
	// SELECT stream_id, name, stream_icon, rating, category_id, container_extension, added FROM vod_streams WHERE source_id=?
}
func (d *DB) LoadVodCategories(sourceId int64) ([]VodCategory, error) {
	// SELECT category_id, name, parent_id FROM vod_categories WHERE source_id=?
}
```

- [ ] **Step 2: 写 vod_test.go（模式同 live_test.go：insert→load→覆盖 replace→source 隔离）**

```go
package db

import "testing"

func TestVodReplaceAndLoad(t *testing.T) {
	d := newTestDB(t)
	cats := []VodCategory{{CategoryId: "10", Name: "Action"}}
	if err := d.ReplaceVodCategories(3, cats); err != nil {
		t.Fatal(err)
	}
	streams := []VodStream{{StreamId: 501, Name: "Movie A", CategoryId: strPtr("10"), ContainerExtension: strPtr("mp4")}}
	if err := d.ReplaceVodStreams(3, streams); err != nil {
		t.Fatal(err)
	}
	got, err := d.LoadVodStreams(3)
	if err != nil || len(got) != 1 || got[0].Name != "Movie A" {
		t.Fatalf("vod: %+v %v", got, err)
	}
	c, _ := d.LoadVodCategories(3)
	if len(c) != 1 {
		t.Fatal("vod cats missing")
	}
}
```

- [ ] **Step 3: vod_service.go 透传 + 注册 + 测试 + commit**

Run: `go test ./internal/db/ && go build ./...`
```bash
git add -A
git commit -m "feat: vod repository + service"
```

---

### Task 8: Series 仓储 + SeriesService

**Files:**
- Create: `internal/db/series.go`、`internal/db/series_test.go`、`internal/services/series_service.go`
- Modify: `main.go`

**Interfaces:**
- Produces: `SeriesItem{seriesId,name,cover,plot,cast,director,genre,releaseDate,rating,categoryId,added}`、`SeriesCategory{categoryId,name,parentId}`；`db.ReplaceSeriesCategories`、`db.ReplaceSeriesItems`、`db.LoadSeriesItems`、`db.LoadSeriesCategories`；`SeriesService` 透传

- [ ] **Step 1: 写 series.go（SQL 从 src/stores/seriesStore.ts 移植，模式同 Task 7）**

```go
package db

type SeriesItem struct {
	SeriesId    int64   `json:"seriesId"`
	Name        string  `json:"name"`
	Cover       *string `json:"cover"`
	Plot        *string `json:"plot"`
	Cast        *string `json:"cast"`
	Director    *string `json:"director"`
	Genre       *string `json:"genre"`
	ReleaseDate *string `json:"releaseDate"`
	Rating      *string `json:"rating"`
	CategoryId  *string `json:"categoryId"`
	Added       *string `json:"added"`
}

type SeriesCategory struct {
	CategoryId string `json:"categoryId"`
	Name       string `json:"name"`
	ParentId   int64  `json:"parentId"`
}

// ReplaceSeriesCategories / ReplaceSeriesItems / LoadSeriesItems / LoadSeriesCategories
// SQL: series_categories 同 live_categories 结构；series_items 12 列
// INSERT OR REPLACE INTO series_items (series_id, source_id, name, cover, plot, cast, director, genre, release_date, rating, category_id, added) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
```

- [ ] **Step 2: series_test.go（模式同 Task 7）+ series_service.go 透传 + 注册**

- [ ] **Step 3: 测试 + 编译 + commit**

Run: `go test ./internal/db/ && go build ./...`
```bash
git add -A
git commit -m "feat: series repository + service"
```

---

### Task 9: Favorites/Progress 仓储 + 两个 Service

**Files:**
- Create: `internal/db/favorites.go`、`internal/db/favorites_test.go`
- Create: `internal/db/progress.go`、`internal/db/progress_test.go`
- Create: `internal/services/favorites_service.go`、`internal/services/progress_service.go`
- Modify: `main.go`

**Interfaces:**
- Produces:
  - `FavoriteStream{streamId,sourceId,name,iconUrl,categoryId}`、`FavoriteVod{vodId,sourceId,name,iconUrl,categoryId}`、`FavoriteSeries{seriesId,sourceId,name,coverUrl,categoryId}`、`FavoritesBundle{streams,vods,series}`
  - `db.ListFavorites() (FavoritesBundle, error)`、`db.IsFavoriteStream(streamId, sourceId int64) (bool, error)`、`db.ToggleFavoriteStream(f FavoriteStream) (bool, error)`（返回添加= true）、Vod/Series 同型、`db.ClearFavorites() error`（三表）、`db.ClearAll() error`（三表 + watch_progress）
  - `WatchProgress{contentId,sourceId,contentType,name,icon,position,duration,lastWatched}`
  - `db.ListProgress() ([]WatchProgress, error)`（ORDER BY last_watched DESC）、`db.SaveProgress(p WatchProgress) error`（lastWatched 用 `time.Now().Unix()` 覆盖入参）、`db.ClearHistory() error`
  - `FavoritesService` / `ProgressService` 透传

- [ ] **Step 1: 写 favorites.go**

```go
package db

type FavoriteStream struct {
	StreamId   int64   `json:"streamId"`
	SourceId   int64   `json:"sourceId"`
	Name       string  `json:"name"`
	IconUrl    *string `json:"iconUrl"`
	CategoryId *int64  `json:"categoryId"`
}

type FavoriteVod struct {
	VodId      int64   `json:"vodId"`
	SourceId   int64   `json:"sourceId"`
	Name       string  `json:"name"`
	IconUrl    *string `json:"iconUrl"`
	CategoryId *int64  `json:"categoryId"`
}

type FavoriteSeries struct {
	SeriesId   int64   `json:"seriesId"`
	SourceId   int64   `json:"sourceId"`
	Name       string  `json:"name"`
	CoverUrl   *string `json:"coverUrl"`
	CategoryId *int64  `json:"categoryId"`
}

type FavoritesBundle struct {
	Streams []FavoriteStream `json:"streams"`
	Vods    []FavoriteVod    `json:"vods"`
	Series  []FavoriteSeries `json:"series"`
}

func (d *DB) ListFavorites() (FavoritesBundle, error) {
	var b FavoritesBundle
	// b.Streams: SELECT stream_id, source_id, name, icon_url, category_id FROM favorite_streams
	// b.Vods:    SELECT vod_id, source_id, name, icon_url, category_id FROM favorite_vods
	// b.Series:  SELECT series_id, source_id, name, cover_url, category_id FROM favorite_series
	// 三个独立 query + scan，返回 b
}

func (d *DB) isFavorite(driver, table, idCol string, id, sourceId int64) (bool, error) {
	// 与 driver 无关的通用方法不需要；直接为三表各写一个：
	// SELECT EXISTS(SELECT 1 FROM favorite_streams WHERE stream_id=? AND source_id=?)
}
func (d *DB) IsFavoriteStream(streamId, sourceId int64) (bool, error) { /* EXISTS 查询 */ }
func (d *DB) IsFavoriteVod(vodId, sourceId int64) (bool, error)      { /* 同型 */ }
func (d *DB) IsFavoriteSeries(seriesId, sourceId int64) (bool, error) { /* 同型 */ }

// Toggle 模式（以 stream 为例）：
func (d *DB) ToggleFavoriteStream(f FavoriteStream) (bool, error) {
	exists, err := d.IsFavoriteStream(f.StreamId, f.SourceId)
	if err != nil {
		return false, err
	}
	if exists {
		_, err = d.conn.Exec("DELETE FROM favorite_streams WHERE stream_id=? AND source_id=?", f.StreamId, f.SourceId)
		return false, err
	}
	_, err = d.conn.Exec(
		"INSERT INTO favorite_streams (stream_id, source_id, name, icon_url, category_id) VALUES (?,?,?,?,?)",
		f.StreamId, f.SourceId, f.Name, f.IconUrl, f.CategoryId)
	return true, err
}
// ToggleFavoriteVod：vod_id/表 favorite_vods/列 icon_url
// ToggleFavoriteSeries：series_id/表 favorite_series/列 cover_url

func (d *DB) ClearFavorites() error {
	// tx: DELETE FROM favorite_streams; DELETE FROM favorite_vods; DELETE FROM favorite_series; commit
}

func (d *DB) ClearAll() error {
	// tx: 三表 + DELETE FROM watch_progress; commit
}
```

- [ ] **Step 2: 写 progress.go**

```go
package db

import "time"

type WatchProgress struct {
	ContentId   string  `json:"contentId"`
	SourceId    int64   `json:"sourceId"`
	ContentType string  `json:"contentType"`
	Name        string  `json:"name"`
	Icon        *string `json:"icon"`
	Position    int64   `json:"position"`
	Duration    int64   `json:"duration"`
	LastWatched int64   `json:"lastWatched"`
}

func (d *DB) ListProgress() ([]WatchProgress, error) {
	// SELECT content_id, source_id, content_type, name, icon, position, duration, last_watched FROM watch_progress ORDER BY last_watched DESC
}

func (d *DB) SaveProgress(p WatchProgress) error {
	// INSERT OR REPLACE INTO watch_progress (content_id, source_id, content_type, name, icon, position, duration, last_watched)
	// VALUES (?,?,?,?,?,?,?,?)  with time.Now().Unix() 作为 last_watched（忽略 p.LastWatched）
}

func (d *DB) ClearHistory() error {
	// DELETE FROM watch_progress
}
```

- [ ] **Step 3: 写 favorites_test.go + progress_test.go**

```go
package db

import "testing"

func TestFavorites(t *testing.T) {
	d := newTestDB(t)
	f := FavoriteStream{StreamId: 1, SourceId: 5, Name: "CNN"}
	added, err := d.ToggleFavoriteStream(f)
	if err != nil || !added {
		t.Fatalf("toggle add: %v %v", added, err)
	}
	ok, _ := d.IsFavoriteStream(1, 5)
	if !ok {
		t.Fatal("should be favorite")
	}
	added, err = d.ToggleFavoriteStream(f)
	if err != nil || added {
		t.Fatalf("toggle remove: %v %v", added, err)
	}
	b, err := d.ListFavorites()
	if err != nil || len(b.Streams) != 0 {
		t.Fatalf("list after remove: %+v %v", b, err)
	}
	v := FavoriteVod{VodId: 9, SourceId: 5, Name: "Vod A"}
	if _, err := d.ToggleFavoriteVod(v); err != nil {
		t.Fatal(err)
	}
	s := FavoriteSeries{SeriesId: 3, SourceId: 5, Name: "Series A"}
	if _, err := d.ToggleFavoriteSeries(s); err != nil {
		t.Fatal(err)
	}
	if err := d.ClearFavorites(); err != nil {
		t.Fatal(err)
	}
	b, _ = d.ListFavorites()
	if len(b.Streams)+len(b.Vods)+len(b.Series) != 0 {
		t.Fatalf("clear failed: %+v", b)
	}
}

func TestProgress(t *testing.T) {
	d := newTestDB(t)
	if err := d.SaveProgress(WatchProgress{ContentId: "c1", SourceId: 1, ContentType: "movie", Name: "M", Position: 10, Duration: 100}); err != nil {
		t.Fatal(err)
	}
	list, err := d.ListProgress()
	if err != nil || len(list) != 1 || list[0].LastWatched == 0 {
		t.Fatalf("progress: %+v %v", list, err)
	}
	if err := d.ClearHistory(); err != nil {
		t.Fatal(err)
	}
	list, _ = d.ListProgress()
	if len(list) != 0 {
		t.Fatal("clear history failed")
	}
}
```

- [ ] **Step 4: 两个 service 透传 + main.go 注册**

```go
// favorites_service.go
type FavoritesService struct{ DB *db.DB }
// ListFavorites / IsFavoriteStream / ToggleFavoriteStream / IsFavoriteVod / ToggleFavoriteVod /
// IsFavoriteSeries / ToggleFavoriteSeries / ClearFavorites / ClearAll 全部透传

// progress_service.go
type ProgressService struct{ DB *db.DB }
// ListProgress / SaveProgress / ClearHistory 透传
```

- [ ] **Step 5: 测试 + 编译 + commit**

Run: `go test ./internal/db/ && go build ./...`
```bash
git add -A
git commit -m "feat: favorites + progress repositories and services"
```

---

### Task 10: 前端整体复制 + 依赖调整

**Files:**
- Copy: `D:\study\WowIPTVDesktop\src\**` → `frontend/src/`（全量，含 assets/public 里被 src 引用的 `assets/app-icon.png`）
- Copy: `D:\study\WowIPTVDesktop\public\**` → `frontend/public/`（旧项目 public 有图标等）
- Copy: `D:\study\WowIPTVDesktop\index.html` → `frontend/index.html`（标题改 `WowIPTV`）
- Copy: `D:\study\WowIPTVDesktop\tsconfig.json` → `frontend/tsconfig.json`
- Modify: `frontend/package.json`（重写依赖）
- Modify: `frontend/vite.config.ts`（重写）
- Delete: `frontend/src/db/index.ts`、`frontend/src/db/index.test.ts`、全部 `frontend/src/**/*.test.ts`、`frontend/vitest.config.ts`、`frontend/src/components/HelloWorld.vue`、`frontend/src/assets/vue.svg`、`frontend/public/vue.svg`、`frontend/public/wails.png`

**Interfaces:**
- Consumes: 旧项目文件
- Produces: 可安装依赖、可 dev 启动的 frontend（绑定调用留到 Task 11，此时 @tauri-apps/* 包已被移除——先删 db/index.ts 与所有测试，剩余 @tauri-apps import 会暂时编译失败，属预期，Task 11 逐个替换）

- [ ] **Step 1: 复制文件**

```bash
Copy-Item -Recurse "D:\study\WowIPTVDesktop\src\*" "D:\study\WowIPTVDesktopGo\frontend\src\"
Copy-Item -Recurse "D:\study\WowIPTVDesktop\public\*" "D:\study\WowIPTVDesktopGo\frontend\public\"
Copy-Item "D:\study\WowIPTVDesktop\index.html" "D:\study\WowIPTVDesktopGo\frontend\index.html"
Copy-Item "D:\study\WowIPTVDesktop\tsconfig.json" "D:\study\WowIPTVDesktopGo\frontend\tsconfig.json"
Copy-Item "D:\study\WowIPTVDesktop\vitest.config.ts" "D:\study\WowIPTVDesktopGo\frontend\vitest.config.ts"
```

- [ ] **Step 2: 删除不需要文件**

```bash
Remove-Item "frontend\src\db\index.ts", "frontend\src\db\index.test.ts", "frontend\src\api\m3uParser.test.ts", "frontend\src\api\proxyImage.test.ts", "frontend\src\api\streamUrl.test.ts", "frontend\src\api\xtreamApi.test.ts", "frontend\src\composables\useTmdb.test.ts", "frontend\src\composables\useUpdateCheck.test.ts", "frontend\src\errors.test.ts", "frontend\src\stores\playerStore.test.ts", "frontend\src\stores\seriesStore.test.ts", "frontend\src\stores\settingsStore.test.ts", "frontend\src\stores\sourceStore.test.ts", "frontend\src\stores\vodStore.test.ts", "frontend\src\components\HelloWorld.vue", "frontend\src\assets\vue.svg", "frontend\public\vue.svg", "frontend\public\wails.png", "frontend\vitest.config.ts" -ErrorAction SilentlyContinue
```

- [ ] **Step 3: 重写 package.json**

```json
{
  "name": "frontend",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vue-tsc --noEmit && vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "@lucide/vue": "^1.28.0",
    "@wailsio/runtime": "latest",
    "artplayer": "^5.4.0",
    "hls.js": "^1.6.16",
    "mpegts.js": "^1.8.0",
    "naive-ui": "^2.44.1",
    "ofetch": "^1.5.1",
    "pinia": "^4.0.2",
    "vue": "^3.5.13",
    "vue-i18n": "^11.4.8",
    "vue-router": "^5.2.0"
  },
  "devDependencies": {
    "@tailwindcss/vite": "^4.3.3",
    "@vitejs/plugin-vue": "^5.2.1",
    "@types/node": "^26.1.2",
    "typescript": "~5.6.2",
    "vite": "^6.0.3",
    "vue-tsc": "^2.1.10"
  }
}
```

- [ ] **Step 4: 重写 vite.config.ts**

```ts
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  base: "./",
  clearScreen: false,
});
```

- [ ] **Step 5: index.html 标题改 WowIPTV**

`frontend/index.html` 中 `<title>` 改为 `WowIPTV`。

- [ ] **Step 6: 安装依赖 + 验证（允许 TS 错误，@tauri-apps 包不存在属预期）**

Run: `pnpm install`（workdir `frontend/`）
Expected: 安装成功（@tauri-apps/* 已不在依赖，安装无碍）。
Run: `pnpm exec vite build` 失败属预期——Task 11 替换 import 后恢复。跳过此步，仅确认 `node_modules` 生成。

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat: copy tauri frontend into wails project, adjust deps"
```

---

### Task 11: 绑定生成 + 非 store 文件替换（api/composables/components/views）

**Files:**
- Create: `frontend/bindings/`（wails3 generate bindings）
- Modify: `frontend/src/api/xtreamApi.ts`、`frontend/src/api/proxyImage.ts`、`frontend/src/composables/useUpdateCheck.ts`
- Modify: `frontend/src/components/TitleBar.vue`、`frontend/src/components/ArtPlayerView.vue`、`frontend/src/components/UpdateChecker.vue`
- Modify: `frontend/src/views/SettingsView.vue`、`frontend/src/components/settings/SourceForm.vue`

**Interfaces:**
- Consumes: Task 2-9 的 Go service 绑定
- Produces: 全部非 store 文件的 Tauri import 清零；`HttpService`/`AppService`/`DialogService`/`OpenerService`/`WindowService`/`SourcesService` 等绑定在 store 文件中的调用形态示例（Task 12-15 沿用）

- [ ] **Step 1: 生成绑定并记录形态**

Run: `wails3 generate bindings -clean`
然后：`Get-ChildItem frontend/bindings -Recurse -Filter *.ts | Select-Object FullName`
打开 2-3 个生成文件（如 `HttpService.ts`、`WindowService.ts`、`SourcesService.ts`），**记录**：
1. 绑定目录相对 `frontend/src` 的 import 路径（预期 `../../bindings/...`）
2. 方法调用形态：位置参数 `HttpService().HttpRequest(url, query, timeoutMs, method)` vs 具名对象 `HttpService().HttpRequest({ url, query, timeoutMs, method })`
3. 返回值是否 Promise、错误 reject 形态
后续所有 import/调用按记录的实际形态写。若绑定含未用 service（window 事件等），正常。

- [ ] **Step 2: 替换 api/composables 三文件**

`xtreamApi.ts`：
```ts
import { HttpService } from "<记录的实际路径>/HttpService";
```
`get<T>` 内调用改为：
```ts
const res = await HttpService().HttpRequest(
  `${baseUrl(this.source)}player_api.php`,
  { username, password, action, ...query },
  30000,
  "GET"
).catch((e: unknown) => {
  throw new NetworkError(e instanceof Error ? e.message : String(e));
});
```
（调用形态以 Step 1 记录为准。）res 类型为绑定生成的 `HttpResponse`（字段 ok/status/body/contentType 与旧 invoke 返回一致），后续 `res.ok`/`res.status`/`res.body` 引用不变。

`proxyImage.ts`：
```ts
import { HttpService } from "<路径>/HttpService";
const res = await HttpService().HttpImage(src);
const dataUrl = `data:${res.mime};base64,${res.base64}`;
```

`useUpdateCheck.ts`：
```ts
import { AppService } from "<路径>/AppService";
import { HttpService } from "<路径>/HttpService";
const current = await AppService().AppVersion();
const res = await HttpService().HttpRequest(API, {}, 15000, "GET");
```

- [ ] **Step 3: 替换 TitleBar.vue**

```vue
<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { NInput } from "naive-ui";
import { useI18n } from "vue-i18n";
import { EventsOn } from "@wailsio/runtime";
import { WindowService } from "<路径>/WindowService";
import { Copy, Minus, Search, Square, X } from "@lucide/vue";
import appIcon from "../assets/app-icon.png";

// 原 `const win = getCurrentWindow();` 与 data-tauri-drag-region 移除：
// 外层 div 加 style="--wails-draggable: drag" 实现无边框拖拽
// 右侧按钮组与搜索框容器加 style="--wails-draggable: no-drag"
const maximized = ref(false);
onMounted(async () => {
  maximized.value = await WindowService().IsMaximised();
  EventsOn("window:resize", (m: boolean) => { maximized.value = m; });
});
```
按钮事件改为：
```vue
@click="WindowService().Minimise()"   <!-- 原 win.minimize() -->
@click="WindowService().ToggleMaximise()" <!-- 原 win.toggleMaximize() -->
@click="WindowService().Close()"      <!-- 原 win.close() -->
```
模板外层 div：`<div class="h-12 ... select-none" style="--wails-draggable: drag">`；搜索框外层 `flex-1` 容器与右侧按钮容器分别加 `style="--wails-draggable: no-drag"`。若 dev 冒烟发现拖拽无效（v3 可能用 `-webkit-app-region: drag`），改用 `-webkit-app-region` 并验证。

- [ ] **Step 4: 替换 ArtPlayerView.vue（仅删 workaround）**

删除：第 6 行 `import { getCurrentWindow } ...`、第 43-100 行（`patchCount` 到 `restoreFullscreenRequest` 整个块）、`onMounted` 里 `patchFullscreenRequest();`、`onBeforeUnmount` 里 `restoreFullscreenRequest();`。其余不动（artplayer `fullscreen: true` 已配置）。

- [ ] **Step 5: 替换 UpdateChecker.vue / SettingsView.vue**

`UpdateChecker.vue`：
```ts
import { OpenerService } from "<路径>/OpenerService";
// action 里：onClick: () => OpenerService().OpenUrl(r.url)
```

`SettingsView.vue`：
```ts
import { AppService } from "<路径>/AppService";
import { OpenerService } from "<路径>/OpenerService";
// line 36: AppService().AppVersion().then(v => version.value = v).catch(() => {})
// line 49: onPositiveClick: () => OpenerService().OpenUrl(r.url)
// line 169: @click="OpenerService().OpenUrl(`https://github.com/${GITHUB_REPO}`)"
```

- [ ] **Step 6: 替换 SourceForm.vue**

```ts
import { DialogService } from "<路径>/DialogService";
import { FileService } from "<路径>/FileService";
import { HttpService } from "<路径>/HttpService";

// importFile():
const picked = await DialogService().OpenFile().catch(() => "");
if (!picked) return;
const content = await FileService().ReadFile(picked);

// testConnection() m3u 分支：
const res = await HttpService().HttpRequest(input.serverUrl, {}, 30000, "GET").catch(() => ({ ok: false, status: 0 }));
```
（DialogService.OpenFile 取消返回空串，`!picked` 直接拦截。）

- [ ] **Step 7: 类型检查**

Run: `pnpm exec vue-tsc --noEmit`（workdir `frontend/`）
Expected: 除 store 文件（Task 12-15 未改，仍 import `../db` 或残留 SQL）外无错误。若绑定生成类型与预期差异（如 nullable 字段类型），记录差异并在对应映射处加 `?? null` 适配。

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat: replace tauri api calls in api/composables/components/views"
```

---

### Task 12: sourceStore + syncStore 改造

**Files:**
- Modify: `frontend/src/stores/sourceStore.ts`（重写 SQL 相关函数）
- Modify: `frontend/src/stores/syncStore.ts`
- Delete: `frontend/src/db/`（目录，已无文件，确认删除）

**Interfaces:**
- Consumes: `SourcesService`（Task 5）、`LiveService`/`VodService`/`SeriesService`（Task 6-8）
- Produces: 无 SQL 残留的 sourceStore/syncStore

- [ ] **Step 1: 重写 sourceStore.ts**

```ts
import { computed, ref } from "vue";
import { defineStore } from "pinia";
import type { Source, SourceType } from "../types";
import { SourcesService } from "<绑定路径>/SourcesService";

interface SourceInput {
  name: string; serverUrl: string;
  username: string; password: string; type: SourceType;
  m3uContent?: string;
}

interface Row {
  id: number; name: string; serverUrl: string;
  username: string; password: string; type: SourceType;
  isActive: number; m3uContent: string | null;
}

function mapRow(r: Row): Source {
  return {
    id: r.id, name: r.name, serverUrl: r.serverUrl,
    username: r.username, password: r.password, type: r.type,
    isActive: r.isActive === 1,
    m3uContent: r.m3uContent ?? undefined,
  };
}

export const useSourceStore = defineStore("source", () => {
  const sources = ref<Source[]>([]);
  const loaded = ref(false);
  const activeSource = computed(() => sources.value.find((s) => s.isActive) ?? null);

  async function loadSources() {
    const rows = await SourcesService().ListSources();
    if (rows.length === 0) {
      migrateFromLocalStorage();
    } else {
      sources.value = rows.map(mapRow);
      if (!sources.value.some((s) => s.isActive) && sources.value.length > 0) {
        const first = sources.value[0];
        await SourcesService().ActivateSource(first.id);
        first.isActive = true;
      }
    }
    loaded.value = true;
  }

  function migrateFromLocalStorage() { /* 原样保留 */ }

  async function addSource(input: SourceInput): Promise<Source> {
    const created = await SourcesService().CreateSource({
      name: input.name, serverUrl: input.serverUrl,
      username: input.username, password: input.password, type: input.type,
      m3uContent: input.m3uContent ?? null,
    });
    const src: Source = { id: created.id, ...input, isActive: created.isActive === 1 };
    sources.value.push(src);
    return src;
  }

  async function updateSource(id: number, input: SourceInput) {
    await SourcesService().UpdateSource(id, {
      name: input.name, serverUrl: input.serverUrl,
      username: input.username, password: input.password, type: input.type,
      m3uContent: input.m3uContent ?? null,
    });
    const idx = sources.value.findIndex((s) => s.id === id);
    if (idx >= 0) sources.value[idx] = { ...sources.value[idx], ...input };
  }

  async function removeSource(id: number) {
    await SourcesService().DeleteSource(id);
    sources.value = sources.value.filter((s) => s.id !== id);
  }

  async function switchSource(id: number) {
    await SourcesService().ActivateSource(id);
    sources.value.forEach((s) => (s.isActive = s.id === id));
  }

  return { sources, loaded, activeSource, loadSources, addSource, updateSource, removeSource, switchSource };
});
```
注意：删除激活转移前端逻辑（Go DeleteSource 内部处理）；`import { getDb } from "../db"` 删除。

- [ ] **Step 2: 重写 syncStore.ts**

删除 `import { getDb } from "../db"`；`saveUserInfo`/`loadUserInfo` 的 SQL 块替换——user_info 表没有对应 service，**新增方法**：在 Task 5 的 SourcesService 补两个透传，或独立处理。决定：user_info 归属 SyncService，直接在 syncStore 对应 service 中实现。简化：给 `SourcesService` 增加（Task 5 已 commit，此处追加修改）：
```go
// internal/db/sources.go 追加
type UserInfo struct {
	SourceId       int64   `json:"sourceId"`
	Username       *string `json:"username"`
	ExpDate        *string `json:"expDate"`
	MaxConnections *string `json:"maxConnections"`
	ActiveCons     *string `json:"activeCons"`
	Status         *string `json:"status"`
	Auth           *int64  `json:"auth"`
	CreatedAt      *string `json:"createdAt"`
}
func (d *DB) SaveUserInfo(info UserInfo) error   { /* INSERT OR REPLACE INTO user_info (source_id, username, exp_date, max_connections, active_cons, status, auth, created_at) VALUES (?,?,?,?,?,?,?,?) */ }
func (d *DB) LoadUserInfo(sourceId int64) (UserInfo, error) { /* SELECT * FROM user_info WHERE source_id=?，无行返回空结构体 */ }
```
`SourcesService` 加 `SaveUserInfo`/`LoadUserInfo` 透传（重新 `wails3 generate bindings` 后前端才可见——**Step 3 前先重跑绑定**）。

syncStore.ts 新版关键代码：
```ts
import { SourcesService } from "<路径>/SourcesService";
import { LiveService } from "<路径>/LiveService";
import { VodService } from "<路径>/VodService";
import { SeriesService } from "<路径>/SeriesService";

async function saveUserInfo(sourceId: number, info: UserInfo | undefined) {
  if (!info) return;
  userInfo.value[sourceId] = info;
  await SourcesService().SaveUserInfo({
    sourceId, username: info.username ?? null, expDate: info.expDate ?? null,
    maxConnections: info.maxConnections ?? null, activeCons: info.activeCons ?? null,
    status: info.status ?? null, auth: info.auth ?? null, createdAt: info.createdAt ?? null,
  });
}

async function loadUserInfo(sourceId: number) {
  const r = await SourcesService().LoadUserInfo(sourceId);
  if (r.username !== null || r.expDate !== null) {  // 有数据判定
    userInfo.value[sourceId] = {
      username: r.username ?? undefined, expDate: r.expDate ?? undefined,
      maxConnections: r.maxConnections ?? undefined, activeCons: r.activeCons ?? undefined,
      status: r.status ?? undefined, auth: r.auth ?? undefined, createdAt: r.createdAt ?? undefined,
    };
  }
}
```
`syncSource` 里 `live.cacheStreams(source)` 等调用不变（liveStore 方法签名 Task 13 保持）。

- [ ] **Step 3: 重跑绑定**

Run: `wails3 generate bindings -clean`（新增 SaveUserInfo/LoadUserInfo 后前端才有类型）

- [ ] **Step 4: 类型检查**

Run: `pnpm exec vue-tsc --noEmit`（workdir `frontend/`）
Expected: liveStore/vodStore/seriesStore/progressStore 仍报错（Task 13-15），sourceStore/syncStore 无错。

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: migrate source/sync stores to wails bindings"
```

---

### Task 13: liveStore 改造

**Files:**
- Modify: `frontend/src/stores/liveStore.ts`

**Interfaces:**
- Consumes: `LiveService`（Task 6）、`HttpService`（Task 2）
- Produces: 无 SQL 的 liveStore；`cacheStreams`/`loadCachedStreams`/`cacheEpgOne`/`cacheEpg`/`loadCachedEpg` 新实现

- [ ] **Step 1: import 替换**

```ts
import { HttpService } from "<路径>/HttpService";
import { LiveService } from "<路径>/LiveService";
```
删除 `import { getDb } from "../db"`。

- [ ] **Step 2: 各函数替换**

`loadCategories()` 分类落库部分：
```ts
await LiveService().ReplaceLiveCategories(a.id, list.map((c) => ({
  categoryId: c.categoryId, name: c.categoryName, parentId: c.parentId,
})));
```

`loadM3uStreams()` 的 invoke 块：
```ts
const res = await HttpService().HttpRequest(a.serverUrl, {}, 30000, "GET").catch((e) => {
  throw new Error(e instanceof Error ? e.message : String(e));
});
```

`cacheStreams()`：
```ts
async function cacheStreams(source?: Source) {
  const a = source ?? active.value;
  if (!a) return;
  await LiveService().ReplaceLiveCategories(a.id, categories.value.map((c) => ({
    categoryId: c.categoryId, name: c.categoryName, parentId: c.parentId,
  })));
  await LiveService().ReplaceLiveStreams(a.id, streams.value.map((s) => ({
    streamId: s.streamId, name: s.name, streamIcon: s.streamIcon ?? null,
    epgChannelId: s.epgChannelId ?? null, categoryId: s.categoryId ?? null,
    tvArchive: s.tvArchive ?? 0, m3uUrl: s.m3uUrl ?? null, added: s.added ?? null,
  })));
}
```

`loadCachedStreams()`：
```ts
const rows = await LiveService().LoadLiveStreams(a.id);
if (rows.length > 0) {
  streams.value = rows.map((r) => ({
    streamId: r.streamId, name: r.name, streamIcon: r.streamIcon ?? undefined,
    epgChannelId: r.epgChannelId ?? undefined, categoryId: r.categoryId ?? undefined,
    tvArchive: r.tvArchive ?? 0, m3uUrl: r.m3uUrl ?? undefined, added: r.added ?? undefined,
  }));
}
const catRows = await LiveService().LoadLiveCategories(a.id);
if (catRows.length > 0) {
  categories.value = catRows.map((r) => ({
    categoryId: r.categoryId, categoryName: r.name, parentId: r.parentId,
  }));
}
```
（`getDb()`、`db.select`、`db.execute` 全部删除；原 Row 内联类型删除。）

`cacheEpgOne()`：
```ts
async function cacheEpgOne(streamId: number, entries: EpgEntry[]) {
  const a = active.value;
  if (!a) return;
  await LiveService().ReplaceEpgForStream(a.id, streamId, entries.map((e) => ({
    streamId, epgId: e.epgId ?? null, title: e.title ?? null, description: e.description ?? null,
    startTimestamp: e.startTimestamp ?? null, stopTimestamp: e.stopTimestamp ?? null,
    nowPlaying: e.nowPlaying ?? null,
  })));
}
```

`cacheEpg()`：
```ts
async function cacheEpg(source?: Source) {
  const a = source ?? active.value;
  if (!a) return;
  const flat: Array<{ streamId: number; epgId?: string; title?: string; description?: string; startTimestamp?: number; stopTimestamp?: number; nowPlaying?: number }> = [];
  for (const [sid, entries] of Object.entries(allEpg.value)) {
    for (const e of entries) {
      flat.push({ streamId: Number(sid), epgId: e.epgId, title: e.title, description: e.description, startTimestamp: e.startTimestamp, stopTimestamp: e.stopTimestamp, nowPlaying: e.nowPlaying });
    }
  }
  await LiveService().ReplaceEpgForSource(a.id, flat.map((e) => ({
    streamId: e.streamId, epgId: e.epgId ?? null, title: e.title ?? null, description: e.description ?? null,
    startTimestamp: e.startTimestamp ?? null, stopTimestamp: e.stopTimestamp ?? null, nowPlaying: e.nowPlaying ?? null,
  })));
}
```

`loadCachedEpg()`：
```ts
const rows = await LiveService().LoadEpg(a.id);
const map: Record<number, EpgEntry[]> = {};
for (const r of rows) {
  if (!map[r.streamId]) map[r.streamId] = [];
  map[r.streamId].push({
    title: r.title ?? undefined, description: r.description ?? undefined,
    startTimestamp: r.startTimestamp ?? undefined, stopTimestamp: r.stopTimestamp ?? undefined,
    nowPlaying: r.nowPlaying ?? undefined,
  });
}
allEpg.value = map;
```

其余函数（loadStreams/loadEpg/loadAllEpg/abortEpg/drainEpgQueue/enqueueEpgFetch/selectCategory/selectStream）不动。

- [ ] **Step 3: 类型检查**

Run: `pnpm exec vue-tsc --noEmit`（workdir `frontend/`）
Expected: 剩余错误仅 vodStore/seriesStore/progressStore。

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: migrate live store to wails bindings"
```

---

### Task 14: vodStore + seriesStore 改造

**Files:**
- Modify: `frontend/src/stores/vodStore.ts`、`frontend/src/stores/seriesStore.ts`

**Interfaces:**
- Consumes: `VodService`（Task 7）、`SeriesService`（Task 8）

- [ ] **Step 1: vodStore.ts**

import：`VodService`，删 `getDb`。
`cacheAll()`：
```ts
await VodService().ReplaceVodCategories(a.id, categories.value.map((c) => ({
  categoryId: c.categoryId, name: c.categoryName, parentId: c.parentId,
})));
await VodService().ReplaceVodStreams(a.id, items.value.map((s) => ({
  streamId: s.streamId, name: s.name, streamIcon: s.streamIcon ?? null,
  rating: s.rating ?? null, categoryId: s.categoryId ?? null,
  containerExtension: s.containerExtension ?? null, added: s.added ?? null,
})));
```
`loadCached()`：
```ts
const rows = await VodService().LoadVodStreams(a.id);
if (rows.length > 0) {
  items.value = rows.map((r) => ({
    streamId: r.streamId, name: r.name, streamIcon: r.streamIcon ?? undefined,
    rating: r.rating ?? undefined, categoryId: r.categoryId ?? undefined,
    containerExtension: r.containerExtension ?? undefined, added: r.added ?? undefined,
  }));
}
const catRows = await VodService().LoadVodCategories(a.id);
if (catRows.length > 0) {
  categories.value = catRows.map((r) => ({
    categoryId: r.categoryId, categoryName: r.name, parentId: r.parentId,
  }));
}
```

- [ ] **Step 2: seriesStore.ts（同型）**

`cacheAll()` → `SeriesService().ReplaceSeriesCategories(...)` + `SeriesService().ReplaceSeriesItems(...)`（items 映射字段：seriesId/name/cover/plot/cast/director/genre/releaseDate/rating/categoryId/added，`?? null`）。
`loadCached()` → `LoadSeriesItems` / `LoadSeriesCategories`，映射字段 `?? undefined`。

- [ ] **Step 3: 类型检查**

Run: `pnpm exec vue-tsc --noEmit`（workdir `frontend/`）
Expected: 剩余错误仅 progressStore。

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: migrate vod/series stores to wails bindings"
```

---

### Task 15: progressStore 改造

**Files:**
- Modify: `frontend/src/stores/progressStore.ts`

**Interfaces:**
- Consumes: `FavoritesService`/`ProgressService`（Task 9）

- [ ] **Step 1: 重写 SQL 相关函数**

import：`FavoritesService`、`ProgressService`，删 `getDb` 与 `ProgressRow`/`FavoriteStreamRow`/`FavoriteVodRow`/`FavoriteSeriesRow` 四个 snake_case 接口（Row 数据现在来自 Go 结构体，字段即 camelCase）。

`loadAll()`：
```ts
async function loadAll() {
  const rows = await ProgressService().ListProgress();
  progressList.value = rows.map((r) => ({
    contentId: r.contentId, sourceId: r.sourceId, contentType: r.contentType as StreamType,
    name: r.name, icon: r.icon ?? undefined, position: r.position, duration: r.duration,
    lastWatched: r.lastWatched,
  }));
  const bundle = await FavoritesService().ListFavorites();
  favoriteStreams.value = bundle.streams.map((r) => ({
    streamId: r.streamId, sourceId: r.sourceId, name: r.name,
    iconUrl: r.iconUrl ?? undefined, categoryId: r.categoryId ?? undefined,
  }));
  favoriteVods.value = bundle.vods.map((r) => ({
    vodId: r.vodId, sourceId: r.sourceId, name: r.name,
    iconUrl: r.iconUrl ?? undefined, categoryId: r.categoryId ?? undefined,
  }));
  favoriteSeries.value = bundle.series.map((r) => ({
    seriesId: r.seriesId, sourceId: r.sourceId, name: r.name,
    coverUrl: r.coverUrl ?? undefined, categoryId: r.categoryId ?? undefined,
  }));
}
```

`saveProgress()`：
```ts
await ProgressService().SaveProgress({
  contentId: p.contentId, sourceId: p.sourceId, contentType: p.contentType,
  name: p.name, icon: p.icon ?? null, position: p.position, duration: p.duration,
});
```

`isFavoriteStream` → `FavoritesService().IsFavoriteStream(f.streamId, f.sourceId)`；`toggleFavoriteStream` → `FavoritesService().ToggleFavoriteStream({ streamId: f.streamId, sourceId: f.sourceId, name: f.name, iconUrl: f.iconUrl ?? null, categoryId: f.categoryId ?? null })`（返回 boolean，直接 return）。Vod/Series 同型。

`clearAll()` → `FavoritesService().ClearAll()`；`clearFavorites()` → `FavoritesService().ClearFavorites()`；`clearHistory()`/`clearProgress()` → `ProgressService().ClearHistory()`。均 `await loadAll()`。

- [ ] **Step 2: 全量类型检查**

Run: `pnpm exec vue-tsc --noEmit`（workdir `frontend/`）
Expected: **零错误**（grep 确认无 `@tauri-apps`、无 `getDb`、无 `db.select`/`db.execute` 残留）：
```bash
rg "@tauri-apps|getDb|db\.select|db\.execute" frontend/src  # 无输出
```

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat: migrate progress store, remove all tauri deps"
```

---

### Task 16: 全量构建 + 手动验收

**Files:**
- Modify: `Taskfile.yml`（补 bindings 任务）
- Modify: `frontend/index.html`（若标题未改，Task 10 完成）

**Interfaces:**
- Consumes: 全部任务产物
- Produces: 可运行应用

- [ ] **Step 1: Taskfile 补 bindings 任务**

```yaml
  bindings:
    summary: Regenerates the TypeScript bindings for the frontend
    cmds:
      - wails3 generate bindings -clean
```

- [ ] **Step 2: 全量构建**

Run: `task build`（或 `wails3 build`，workdir 根目录）
Expected: `pnpm build`（vue-tsc 零错误 + vite build）+ Go 编译 + 打包成功，产出 `bin/` 下可执行文件。

- [ ] **Step 3: 启动冒烟**

Run: `task dev`
Expected 清单（对照 spec 成功标准）：
1. 无边框窗口、默认最大化、min 720×520 生效
2. 标题栏三键工作（min/max/close），拖拽移动窗口
3. 设置页显示版本 `0.1.0`
4. 添加 Xtream 源 → 测试连接 OK → 同步：直播分类/频道出现，EPG 加载
5. 播放直播流（hls/mpegts）；播放器全屏切换正常
6. 点播/剧集列表、详情、季集
7. 播放进度保存，重启应用后历史/收藏/进度仍在（数据持久化）
8. M3U 源：文件选择 → 导入 → 直播列表
9. 图片正常加载（http_image 代理）
10. 重启第二个实例 → 聚焦已有窗口（单实例）
11. 检查更新按钮 → 版本比对结果正常

任一项失败 → 定位修复（多为绑定形态/类型差异，改前端调用；Go 侧问题改 Go）→ 重跑。

- [ ] **Step 4: 最终 commit**

```bash
git add -A
git commit -m "chore: final build verification and taskfile bindings task"
```

---

## Self-Review 记录

**Spec 覆盖：**
- 4 command 移植 → Task 2/3（Http/File/App）
- SQLite 16 表 + 迁移 → Task 4；数据访问层 → Task 5-9
- dialog/opener/窗口/单实例 → Task 1/3
- 前端复制/依赖/删除 → Task 10；import 替换 8 文件 → Task 11-15
- vite base/端口 → Task 10；Taskfile → Task 16
- 错误处理：绑定 reject 与 invoke reject 同构，前端 catch 零改动（Task 11-15 各处 `.catch` 保留）
- 播放器全屏不定制 → Task 11 Step 4
- 验收清单 → Task 16 Step 3

**已知 beta API 风险点（编译/运行时验证，不以猜测为准）：**
- `SingleInstanceLock`、`WindowStateMaximised`、`OnResize`、`OpenFileDialog(...).Prompter()`、`OpenURL` 名称以 v3.0.0-beta.3 源码为准（Task 1/3 注明验证步骤）
- 绑定生成调用形态（位置 vs 对象参数）以 Task 11 Step 1 实际输出为准
- 无边框拖拽 CSS（`--wails-draggable` vs `-webkit-app-region`）以冒烟为准
