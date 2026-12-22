# 真实浏览器连点测试框架（`/tests/browser/`）

本目录是项目**所有真实浏览器连点交互、前端 Mock 流程验收与截图/报错取证的唯一收口入口**（由 `scripts/check-browser-rules.mjs` 的 `BROWSER001/002` 静态门禁守护）。

- **严禁**在仓库其他目录私自引入 Playwright、新建额外的 `playwright*.config.*` 或散落一次性测试脚本；
- **默认安全策略**：不传选择范围时只显示帮助、不自动盲跑全站；本地默认复用系统已安装的 Edge / Chrome（免重复下载浏览器二进制）；写操作用例默认拦截，须显式加 `--allow-write` 且禁止指向生产域名。

---

## 一、 快速使用命令

在仓库根目录运行（可通过 `node tests/browser/cli.mjs` 或 `npm run test:browser -- ...` / `make browser-test ARGS="..."` 调用）：

```bash
# 1. 查看帮助与枚举所有已登记用例（不启动浏览器、不连后端）
node tests/browser/cli.mjs --help
node tests/browser/cli.mjs --list

# 2. 运行无需后端服务的纯前端交互连点用例，并截取主动检查点截图
node tests/browser/cli.mjs --case interactive-flow-mocked --suite mocked --screenshots checkpoints --headless

# 3. 连接本地已启动的前端/全栈服务，运行只读冒烟用例
node tests/browser/cli.mjs --case app-shell-smoke --suite live --base-url http://127.0.0.1:5173 --headless

# 4. 指定手机视口（390x844 + 触控模拟）运行某页面全部用例
node tests/browser/cli.mjs --page workbench --device mobile --suite mocked --headless
```

---

## 二、 核心命令行参数

| 参数 | 说明 / 默认值 |
| --- | --- |
| `--list` | 仅列出筛选命中的用例元数据（ID、套件、页面、读写属性、设备），不启动浏览器 |
| `--case <id>` | 按稳定唯一用例 `id` 精确运行单条用例 |
| `--page <key>` | 按用例声明的 `page` 分组筛选（如 `app`、`workbench`） |
| `--feature <key>` | 按页面内子功能 `feature` 筛选 |
| `--suite <live\|mocked>` | 选择 `live`（连真实服务）或 `mocked`（前端拦截 API 交互） |
| `--all` | 显式运行当前筛选条件下的全部用例 |
| `--device <desktop\|mobile>` | 视口设备（默认 `desktop` `1440×900`；可重复传参同时跑双端） |
| `--role <key>` | 注入的业务角色身份（默认 `admin`，由 `runtime/auth.ts` 统一接管） |
| `--mode <attach\|isolated>` | `attach`（默认，连接 `--base-url` 已有服务）或 `isolated`（由配置命令拉起独立服务） |
| `--base-url <url>` | 目标服务地址（未传时读取根 `.env` 的 `BROWSER_BASE_URL` 或 `http://127.0.0.1:${WEB_PORT:-5173}`） |
| `--screenshots <off\|checkpoints>` | 默认 `off`；设为 `checkpoints` 时在 `evidence.screenshot(name)` 处真实落盘截图 |
| `--checkpoint <name>` | 仅截取指定名称的检查点（自动开启检查点截图，可重复传参） |
| `--allow-write` | 允许执行标记了 `write: true` 的有副作用用例（仅限本地/隔离测试地址） |
| `--channel <msedge\|chrome\|chromium>` | 覆盖浏览器通道（Windows 本地默认 `msedge`，CI 默认标准 `chromium`） |
| `--headless` | 无头模式执行（不传则打开可见浏览器窗口便于观察连点过程） |

---

## 三、 产物隔离目录（`.tmp/browser/<run-id>/`）

每次运行都会分配独立 `<run-id>`，所有截图、失败自动取证与报告**只落盘在 gitignore 的 `.tmp/browser/<run-id>/` 下**，绝不污染工作树：

```text
.tmp/browser/<run-id>/
├── run-manifest.json                  # 本次运行参数、目标地址与命中用例清单
├── evidence/
│   ├── <case>-<device>-01-<name>.png  # 主动检查点截图
│   ├── <case>-<device>-FAILURE.png    # 断言失败或页面报错时的自动现场截图
│   ├── <case>-<device>-diagnostics.json # 页面 console.error / pageerror / HTTP 5xx 异常现场
│   └── evidence-summary.json          # 本次全部检查点截图汇总
├── artifacts/                         # Playwright trace / video（按需开启）
├── report/index.html                  # HTML 可视化测试报告
└── report.json                        # 机器可读执行报告
```

---

## 四、 编写新用例规范

1. **存放位置**：真实服务连点放 `tests/browser/cases/live/<page>/`，纯前端拦截交互放 `tests/browser/cases/mocked/<page>/`。
2. **元数据必填**：每个 `.spec.ts` 顶部必须导出 `caseMeta = defineBrowserCase({ id, page, feature, suite, write, description })`，`id` 全仓唯一。
3. **三条硬约束（`BROWSER001` 自动检查）**：
   * 只能从 `../../fixtures/live` 或 `../../fixtures/mocked` 导入 `test` 与 `expect`，不得裸引 `@playwright/test` 启动新浏览器；
   * `mocked` 拦截统一用夹具注入的 `mockApi`，严禁在用例里裸调 `page.route`；
   * 页面跳转一律写相对路径 `await page.goto('/...')`（禁硬编码 `localhost:5173`），截图一律调 `await evidence.screenshot('step-name')`（禁硬编码 `path`）。
