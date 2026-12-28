# {{SLOT_PROJECT_NAME}} 本地开发与环境手册

本手册记录本地开发环境的首次初始化、日常高频检查命令与排错指引。环境依赖、命令或端口变更时须随代码实时同步更新本手册。

---

## 一、 首次本地环境准备

1. **复制根目录唯一环境变量文件**（真实 `.env` 已加入 `.gitignore`，严禁在子目录另建 `.env`）：
   ```bash
   cp configs/.env.example .env
   ```
   > 约定：通过 `.env` 内的 `APP_ENV=development | staging | production` 控制运行环境；宿主机/容器显式注入的真实环境变量优先级高于 `.env`。本地端口若与宿主机既有服务（如本机 PostgreSQL / Redis）冲突，直接在根 `.env` 调整端口变量即可。

2. **启用本地 Git 提交前静态门禁钩子**：
   ```bash
   {{SLOT_HOOKS_INSTALL_CMD}}
   git config --get core.hooksPath
   # 预期输出：.githooks
   ```

---

## 二、 日常高频命令

| 用途 | 命令 |
| --- | --- |
| 运行全套静态检查（含项目规范门禁） | `{{SLOT_CHECK_CMD}}` |
| 仅运行项目规范静态门禁 | `{{SLOT_RULES_CHECK_CMD}}` |
{{SLOT_EXTRA_COMMANDS}}

---

## 三、 本地默认端点（默认仅绑定 `127.0.0.1`）

* **后端 API**：`http://127.0.0.1:8080`（业务接口统一前缀 `/api`，运维探针 `/healthz`、`/readyz`）
* **Web 开发服务**：`http://127.0.0.1:5173`（`/api` 请求由开发代理原样透传至后端；启用 `design-demos/` 插件时，原型索引直览地址为 `http://127.0.0.1:5173/demo`）
{{SLOT_EXTRA_ENDPOINTS}}
* **运行日志落盘位置**：仓库根目录 `logs/`
