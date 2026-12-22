# {{SLOT_PROJECT_NAME}}

{{SLOT_PROJECT_SUMMARY}}

> 总体架构规划见：[docs/architecture.md](docs/architecture.md) · 开发与 Agent 协作约束总入口见：[AGENTS.md](AGENTS.md)

## 目录结构

```text
{{SLOT_PROJECT_NAME}}/
├── AGENTS.md           # Agent 总入口与全局约束（配套 .agent/ 分域专题）
├── .agent/             # 代码地图、工程底座与各端开发规范
├── .agent-memory/      # 真实环境与工具链踩坑经验索引
├── configs/            # 根目录唯一环境变量与配置模板（.env.example）
├── docs/               # 架构蓝图、专题设计、暂缓需求池、计划/报告与运维手册
├── scripts/            # 项目静态门禁与自动化脚本
└── .githooks/          # 本地 Git pre-commit 提交前检查钩子
```

## 快速开始

1. 复制根目录环境变量模板：
   ```bash
   cp configs/.env.example .env
   ```
2. 启用本地提交前静态门禁钩子：
   ```bash
   {{SLOT_HOOKS_INSTALL_CMD}}
   ```
3. 运行项目规范与静态检查：
   ```bash
   {{SLOT_CHECK_CMD}}
   ```
4. 详细本地开发、端口说明与排错步骤见：[docs/runbooks/local-dev.md](docs/runbooks/local-dev.md)。
