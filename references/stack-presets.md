# 常见技术栈插槽与落地参考范例（Stack Presets）

> **重要声明（仅供参考范例，绝非默认强制选型）**：
> 本文档列举的具体语言、框架、库名与命令写法**仅作为常见落地示例供参考**，绝不构成强制默认值。AI 在向用户提出工程能力与技术选型建议时，必须依据 [references/capabilities/README.md](<capabilities/README.md>) 的能力契约，**结合目标项目的实际语言、框架版本、已有依赖与团队习惯重新评估后再推荐**，由用户拍板。

初始化项目并填充 `templates/` 中的 `{{SLOT_*}}` 时，可参照下方对应技术栈的参考范式，将命令、路径、环境变量加载、热重载、运行时接口文档、契约防漂移与部署单口边界接线到位。

---

## 一、 统一调度入口选型预设

### 预设 1：跨语言异构项目 → 根目录 `Makefile`（如 Go + Python + Web）

* **`{{SLOT_CHECK_CMD}}`**：`make check`
* **`{{SLOT_RULES_CHECK_CMD}}`**：`make rules-check`（内部调用 `node scripts/check-rules.mjs` 及可选 `node scripts/check-browser-rules.mjs`）
* **`{{SLOT_HOOKS_INSTALL_CMD}}`**：`make hooks-install`（执行 `git config core.hooksPath .githooks`）
* **Windows 控制台防中文乱码（`Makefile` 头部必加）**：

```makefile
SHELL := bash
ENV_FILE := .env
ifneq (,$(wildcard $(ENV_FILE)))
include $(ENV_FILE)
export
endif

ifeq ($(OS),Windows_NT)
$(shell chcp.com 65001)
endif

.PHONY: check rules-check hooks-install browser-test
rules-check:
	node scripts/check-rules.mjs
	@if [ -f scripts/check-browser-rules.mjs ]; then node scripts/check-browser-rules.mjs; fi

hooks-install:
	git config core.hooksPath .githooks
	@echo "Git hooks enabled: core.hooksPath=.githooks"

browser-test:
	node tests/browser/cli.mjs $(ARGS)
```

### 预设 2：Node / TypeScript 同构全栈或前端项目 → 根目录 `package.json`

* **`{{SLOT_CHECK_CMD}}`**：`npm run check`（或 `pnpm check`）
* **`{{SLOT_RULES_CHECK_CMD}}`**：`npm run check:rules`
* **`{{SLOT_HOOKS_INSTALL_CMD}}`**：`npm run hooks:install`（也可放入 `prepare` 脚本）
* **利用 `pre*` 前置钩子防绕过**：
  ```json
  {
    "scripts": {
      "hooks:install": "git config core.hooksPath .githooks",
      "check:rules": "node scripts/check-rules.mjs && node scripts/check-browser-rules.mjs",
      "prelint": "npm run check:rules",
      "pretest": "npm run check:rules",
      "lint": "biome ci .",
      "type-check": "tsc --noEmit",
      "check": "npm run check:rules && npm run type-check && npm run lint",
      "precommit": "npm run check",
      "test:browser": "node tests/browser/cli.mjs"
    }
  }
  ```

---

## 二、 根目录唯一 `.env` 跨端加载范式

1. **铁律**：全仓只在项目根目录放唯一 `.env`（不入 Git，由 `configs/.env.example` 复制），使用 `APP_ENV=development|staging|production` 控制环境差异；**外部系统/容器已注入的真实环境变量优先级永远高于 `.env` 文件**。
2. **各端读取方式**：
   * **Vite 前端（如 `web/vite.config.ts` 或 `client/vite.config.ts`）**：
     ```ts
     import path from 'node:path';
     import { defineConfig, loadEnv } from 'vite';
     import { designDemosPlugin } from '../scripts/vite-design-demos-plugin.mjs';

     export default defineConfig(({ mode }) => {
       const rootDir = path.resolve(__dirname, '..'); // 若前端在根目录则为 __dirname
       const env = loadEnv(mode, rootDir, '');
       const apiPort = env.API_PORT || '8080';
       const webPort = Number(env.WEB_PORT || '5173');

       return {
         envDir: rootDir,
         envPrefix: 'VITE_',
         plugins: [
           designDemosPlugin({ demosDir: path.join(rootDir, 'design-demos') }),
         ],
         server: {
           host: '127.0.0.1',
           port: webPort,
           proxy: {
             // 原样透传 /api 至后端（不做 rewrite 剥离），与后端统一 /api 前缀及生产反代口径一致
             '/api': {
               target: `http://127.0.0.1:${apiPort}`,
               changeOrigin: true,
             },
           },
           watch: {
             ignored: ['**/.git/**', '**/.worktrees/**', '**/logs/**', '**/.tmp/**', '**/design-demos/**'],
           },
         },
       };
     });
     ```
   * **Go 服务端**：优先读系统 `os.Getenv`，若未设置再向上查找根目录 `.env` 补充默认值（`godotenv.Load("../.env")` 不覆盖既有环境变量）。
   * **Python Worker**：`pydantic-settings` 配置 `env_file="../.env", extra="ignore"`（`pydantic-settings` 默认系统环境变量优先于 `env_file`）。
   * **Docker Compose 生产/本地单口部署**：
     * 默认读取 `${APP_ENV_FILE:-.env}`；
     * 前置 `nginx` 作为对外唯一暴露端口（承载前端静态产物并将 `/api/*` 原样透传反代至内网后端容器，不做路径剥离）；
     * **最小权限环境变量注入**：`postgres` / `redis` 等中间件容器只通过 `environment:` 注入自身所需凭据（如 `POSTGRES_USER`、`POSTGRES_PASSWORD`、`POSTGRES_DB`），**绝不**把包含全部业务密钥的 `env_file` 整份挂载给数据库容器；
     * 校验 Compose 配置时始终带 `--quiet`（`docker compose config --quiet`），防止在日志/终端回显真实密钥。
3. **后端开发态热重载防 Worktree 雪崩参考范例（仅作示例，按实际语言选型）**：
   * 核心模式：**白名单只监听后端源码目录与根目录 `.env` + 显式黑名单排除 `.git`、`.worktrees`、`worktrees`、`logs`、`.tmp`、`design-demos`、前端目录及构建产物目录**。
   * 例如 Go 侧使用热重载守护器（如 `air`）配置 `include_dir = ["cmd", "internal"]` 与 `exclude_dir = [".git", ".worktrees", "logs", ".tmp", "web", "design-demos"]`；Python 侧使用热重载参数仅 `--reload-dir app --reload-env-file ../.env`；Node/TS 侧使用框架 watch 或运行时 watch 仅监听 `server/` 与根 `.env`。

---

## 三、 运行时 API 文档与跨端契约离线防漂移参考范例（按需选配，仅作示例）

* **后端运行时交互文档 + 离线同源导出（参考思路）**：
  * 开发态（如 `APP_ENV=development`）挂载交互式 API 文档 UI（如 Swagger UI / Scalar / Redoc）及对应 OpenAPI JSON 端点，便于联调与实时刷新；生产环境默认关闭文档路由；
  * 同时提供一个**无需连真实数据库、无需监听端口**的离线导出入口（例如 `--dump-openapi contracts/openapi/openapi.json` 或独立构建脚本），确保运行时文档与离线契约共享同一份声明源。
* **OpenAPI + 前端强类型代码生成（以 `orval` 为参考示例，非强制）**：
  * 前端代码生成器读取后端导出的 `contracts/openapi/openapi.json` 生成强类型请求函数与 DTO 到独立只读目录 `src/api/gen/`（底层通过自定义 `mutator`/适配层走项目唯一 `src/api/http.ts`；当契约路径已含 `/api/...` 时，`http.ts` 的 `baseURL` 保持空串 `''`，避免出现 `/api/api/...` 双前缀）；
  * 开发态支持 `api:gen:live` 直接拉取运行中本地后端实时刷新；提交前与 CI 运行“离线重导出 + 重生成 + SHA256 / `git status --porcelain` 比对”，有任何未同步变更直接报错阻断。
* **Protobuf + `buf`（跨语言 gRPC 契约参考示例）**：
  * `contracts/proto/` 为唯一契约源，本地与 CI 严格锁定相同版本的 `protoc-gen-*` 插件，生成产物目录标入 `.gitattributes`（`linguist-generated=true text eol=lf`）并严禁手改。

---

## 四、 前端技术栈常见组合参考范例（仅作示例，实际由模型按项目栈重新评估推荐）

* **现代高定制化 Web 应用（参考示例）**：`React + TypeScript + Vite + Tailwind CSS v4 + CSS Variables 语义 Token + shadcn/ui (Radix UI 原语收口于 components/ui/) + lucide-react + sonner + TanStack Router/Query + zustand（仅客户端 UI 态）+ react-hook-form/zod + 唯一 HTTP 传输封装与 OpenAPI 代码生成（如 axios + orval）+ Biome 2.x（开启 lineEnding: "lf" 与 noFloatingPromises: "error"）+ Vitest + /tests/browser/ (Playwright)`。
  * 门禁配置参考：`FE002` 设置 `uiPrimitives: ['@radix-ui/']`，仅允许 `components/ui/` 导入。
* **中后台高频表单/表格应用（参考示例）**：`React + TypeScript + Vite + Ant Design (ConfigProvider 全局主题 Token 收口) + DataTable 统一表格封装（强制全局唯一 tableId）+ 领域公共选择器（components/business-ui/）+ 唯一 HTTP 传输封装与 OpenAPI 代码生成（如 axios + orval）+ ESLint/Biome + Vitest + /tests/browser/ (Playwright)`。
  * 门禁配置参考：`FE001` 锁唯一请求入口，`FE003` 锁 `design-demos/` 隔离，可选开启 `SEARCH001/002` 搜索转义门禁。
