---
name: ai-project-governance
description: Use when bootstrapping a new project, initializing or upgrading project AI development conventions (AGENTS.md, .agent/, .agent-memory/, docs/, design-demos/, static rule gates, or /tests/browser/ real browser testing framework), or fixing spec-code drift. 当新建项目、初始化或升级项目 AI 开发规范体系、配置静态门禁或浏览器实测框架时使用。
---

# AI Project Governance Bootstrapper & Maintainer

## Overview

这套技能用于为新项目（或存量项目）快速装配一套**渐进式路由、唯一入口收口、软规范配硬门禁、文档与原型生命周期物理隔离、且随代码演进实时同步**的 AI 协作工程规范体系。

所有静态骨架与可运行模块均直接内嵌在技能目录的 `templates/` 下（零第三方依赖包体积，开箱即用）：
- **AI 引导装配（推荐）**：探测项目现状 → 向用户提问选配规则包 → 自动拷贝 `templates/base/` 与所选 `templates/modules/*` → 填充全部技术栈插槽并跑通静态门禁自检。
- **纯静态手动拷贝**：用户也可直接复制 `templates/base/` 及所需 `templates/modules/*` 到目标仓库。

---

## Core Governance Principles

1. **渐进式披露（防上下文爆炸）**：根目录 `AGENTS.md` 严格控制在 **60~90 行**，只放「工作方式 + 按任务强制阅读路由表 + 全局红线 + 文档与规范同步铁律」。具体细则一律下沉至 `.agent/*.md`，严禁往 `AGENTS.md` 堆砌字段表、全量路由清单或排障流水账。
2. **尊重用户习惯，选配而非强加；能力建议反写死**：不同开发者与不同项目形态（Web 全栈、异构 AI 平台、桌面原生/混合应用、宿主插件/浏览器扩展、纯后端等）差异很大。**除了核心文档结构与「规范随代码实时同步铁律」外，编码习惯类红线与工程底座能力必须先向用户确认选配后再落地**。尤其在推荐工程底座能力（如运行时 API 文档、契约自动生成前端请求代码、热重载/配置重载、IPC 收口、i18n、多清单版本同步等）时，**绝不写死具体组件/库名**——必须由模型结合当前技术栈自主思考并提出 1~2 个惯用方案及取舍，由用户拍板（[references/stack-presets.md](<references/stack-presets.md>) 仅为参考范例，绝非默认强推）。
3. **AGENTS.md 必含底线 —— 规范文档随代码实时同步（防规范滞后制造屎山）**：任何装入项目的 `AGENTS.md` **必须在末尾强制包含「规范文档与代码实时同步纪律」**：
   - 开发过程中新增、修改或废弃模块入口、共享组件、公共底座、数据表、环境变量、运行命令或业务规则时，**必须在同一次交付内同步更新对应的 `.agent/*` 与 `docs/*` 规范文档**，严禁让规范停留在旧版本与代码逻辑冲突；
   - 动手前若发现规范文档与实际代码冲突，必须先核实止损（涉及全局红线或业务语义分歧时立即向用户确认），对齐后同步收口文档与代码；
   - 放宽/删除全局架构红线或静态门禁断言前，必须先向用户说明原因并获明确同意。
4. **软规范配零误报硬门禁**：凡是能静态 100% 准确识别的物理红线（如禁子目录 `.env`、禁 `docs/` 放 `.html`、禁前端业务层裸调 `fetch`、禁 `/tests/browser/` 外散落 Playwright 脚本），一律由 `scripts/check-rules.mjs`（及 `scripts/check-browser-rules.mjs`）守护，并挂入 `.githooks/pre-commit`。

---

## Execution Workflow

```dot
digraph governance_flow {
    "Trigger skill" [shape=doublecircle];
    "New or Existing repo?" [shape=diamond];
    "Silent workspace scan" [shape=box];
    "Interactive rule & module selection" [shape=box];
    "Assemble templates + fill all slots" [shape=box];
    "Diff audit + fingerprinted exceptions" [shape=box];
    "Enable .githooks + run real gate check" [shape=box];
    "Report active rules & verified commands" [shape=doublecircle];

    "Trigger skill" -> "Silent workspace scan";
    "Silent workspace scan" -> "New or Existing repo?";
    "New or Existing repo?" -> "Interactive rule & module selection" [label="New / Day-0"];
    "New or Existing repo?" -> "Interactive rule & module selection" [label="Existing repo"];
    "Interactive rule & module selection" -> "Assemble templates + fill all slots" [label="New"];
    "Interactive rule & module selection" -> "Diff audit + fingerprinted exceptions" [label="Existing"];
    "Assemble templates + fill all slots" -> "Enable .githooks + run real gate check";
    "Diff audit + fingerprinted exceptions" -> "Enable .githooks + run real gate check";
    "Enable .githooks + run real gate check" -> "Report active rules & verified commands";
}
```

### Step 1: 静默扫描当前项目（不盲问已知信息）

提问前先检查目标工作区：
- 是否已有 `package.json`、`Makefile`、`go.mod`、`pyproject.toml`、`Cargo.toml`、`src-tauri/`、`manifest.json`、`cordis.patch.yml`、`docker-compose.yml`；
- 识别项目形态（前后端分离 Web 全栈 / 异构多服务 / 桌面原生或混合应用 / 宿主插件或浏览器扩展 / 纯后端 / 纯前端）与目录分布；
- 扫描是否已有 `AGENTS.md`、`CLAUDE.md`、`.agent/`、`docs/`、`tests/` 或 Git 仓库（`.git/`）；
- **盘点已落地的工程底座能力**：顺手检查项目是否已配好运行时 API 文档（OpenAPI/Swagger）、前端契约生成脚本、开发态热重载、健康探针、i18n、多清单版本同步或 `doctor`/`smoke` 脚本——已有的直接记为「已落地」，不要重复建议。

根据扫描结果生成推荐默认选项，减少用户回答负担。

### Step 2: 向用户提问确认「规范模块 + 工程底座能力」选配清单

阅读本技能目录下的 `references/rule-catalog.md`（治理红线与门禁）及 `references/capabilities/README.md`（**只按 Step 1 识别出的项目形态按需读取对应的 2~3 个子文件**）。向用户发起简洁清晰的选配确认（可提供**「一键启用推荐预设」**快捷选项，同时允许按以下 5 组开关自由增减）：

1. **项目拓扑、技术栈与命令入口**：
   - 包含哪些端？（如：`Web 前后端分离` / `异构多服务含独立 Worker` / `桌面原生或混合应用` / `宿主插件或浏览器扩展` / `纯前端` / `纯后端`）
   - 统一开发与检查调度入口用 **`Makefile`**（多语言异构推荐）还是 **`package.json` scripts**（Node/TS 推荐）？
2. **前端、视觉原型与真实浏览器连点框架**（无前端项目自动跳过）：
   - 是否启用 **`frontend-web` 模块**（`ui -> business -> pages` 三层组件单向依赖 + 共享组件登记表 + 全局样式 Token + 可读中文报错/防重/超时非失败/二次确认 + `design-demos/` 物理隔离与 Vite `/demo` 预览插件 + `FE001~003` 门禁）？
   - 是否启用 **PC + 移动端双视图共用同一套业务逻辑（Hook/Model）约束**，以及**多维列表单概念独立筛选控件（禁单框大杂烩混搜）规则**？
   - 是否启用 **`browser-testing` 模块**（`/tests/browser/` 统一 CLI 连点薄框架 + 本地复用 Edge/Chrome + `live`/`mocked` 双 fixture + `.tmp/browser/<run-id>/` 检查点与失败自动取证 + `BROWSER001/002` 防散落门禁）？
3. **代码质量与反屎山工程习惯开关**（向用户确认哪些写入 `AGENTS.md` 与 `.agent/engineering.md`）：
   - **反屎山 · 全量收口与零双轨演进铁律**（强烈推荐：同类组件/口径/底座改造必须先全仓 `grep` 盘点并全量收口，严禁“改一处留十处”；先合并平行入口再改业务；旧代码验证后当场删除不留僵尸兼容副本，跨阶段大改造建 `迁移/实测/删除` 三态台账；收尾 `git grep` 零残留自查）；
   - **全系统统一抽象与底座习惯**（统一网络请求/错误包络、统一服务端分页泛型与排序白名单、统一事务/状态机乐观锁、外部依赖统一出口超时重试、服务端 `LIKE` 安全转义）；
   - **根目录唯一 `.env` 配置收口（`ENV001` 门禁拦截子目录 `.env*`）+ 热重载白名单（显式排除 `.worktrees` 防雪崩）+ 是否对全项目日志规范开启 `LOG001` 静态门禁（强制拦截业务层裸调 `console.log`/`fmt.Println`/`print`/`println!`）**；
   - **可选进阶项**：是否开启「开发期同步强类型监控指标埋点纪律」？是否有未来需跨项目独立抽离复用的「纯核心引擎/算法包」（开启平级双包 + `ARCH002` 零宿主耦合门禁）？
4. **重业务治理、测试交付节奏与项目专属红线**：
   - 是否启用 **`heavy-business` 模块**（`.agent/workflow-rules.md` 唯一写入口表 + `docs/business/` 现实业务口径 + `docs/database.md` + 可选 `docs/user-guide/` 图文教程目录 + `DATA001` 核心表禁物理硬删门禁）？
   - 是否写入 **「长任务（跨模块/多阶段/改表/大重构）交付前必在隔离测试库跑全量集成测试」** 纪律？
   - 本项目是否有 **1~3 条专属业务/安全硬红线**（如：资金额度两阶段 `Freeze -> Settle/Release`、跨进程存储单一所有者、多语言 i18n 键对齐、桌面端系统安全边界）？
5. **工程底座能力建议与落地模式（`references/capabilities/`，按项目形态筛选 3~6 项缺失能力提案）**：
   - 按项目形态从 `references/capabilities/` 挑出最相关的缺失能力（例如前后端分离项目默认推荐**契约闭环标配三件套**：`CAP-BE-01` 运行时接口文档与契约单一源 + `CAP-FE-01` 基于契约自动生成前端请求代码 + `CAP-FE-02` 前端唯一 HTTP/流传输封装，外加 `CAP-BE-02` 后端开发态热重载等；桌面端默认推荐 IPC 唯一通道、Keyring 凭据、多清单版本同步等；插件/扩展默认推荐宿主能力优先复用、兼容适配层、隔离沙箱等）；
   - **逐项由模型自主思考提案**：基于 Step 1 探测到的实际技术栈，为每项给出 1~2 个主流惯用实现思路与取舍（**绝不照搬写死具体组件名**），供用户勾/改/删；
   - **确认落地深度（模式 A / 模式 A+B）**：
     - **模式 A（仅写入规范与蓝图）**：将拍板的选型、验收边界写入 `docs/architecture.md`（标为 `蓝图规划`）与 `.agent/*`，不动业务代码、不装新依赖；
     - **模式 A+B（蓝图 + 顺手落地最小脚手架）**：在完成模式 A 的同时，对用户点名“本次顺手接好”的能力，在确认新增依赖与改动范围后同步接好最小可运行骨架并实跑验证，在 `docs/architecture.md` 标为 `已落地`。

### Step 3: 拷贝装配模板、记录/落地工程能力并彻底消除占位槽位

对照 `references/rule-catalog.md`、`references/capabilities/` 与 `references/stack-presets.md`（参考范例）执行装配：

1. **基础层铺设**：拷贝 `templates/base/` 到目标项目（若是存量项目，绝对不要直接覆盖已有 `README.md`、`.gitignore` 或文档，必须合并增量内容并保留用户既有成果）。
2. **可选模块叠加**：
   - 勾选前端 → 叠加 `templates/modules/frontend-web/`，并在 `AGENTS.md` 路由表登记 `.agent/frontend-rules.md` 与 `design-demos/README.md`；若项目用 Vite，将 `scripts/vite-design-demos-plugin.mjs`（附带 `vite-design-demos-plugin.d.mts` 类型声明）接入 `vite.config.*`（仅 `serve` 开发态生效）；
   - 勾选浏览器连点框架 → 叠加 `templates/modules/browser-testing/`，在根 `package.json` 或 `Makefile` 暴露唯一入口 `test:browser`（`node tests/browser/cli.mjs`）并在 `check-rules` 链路串联 `node scripts/check-browser-rules.mjs`；
   - 勾选异构服务/Worker → 叠加 `templates/modules/multi-service-worker/`，配置 `ARCH001` / `ARCH002` 目录与禁引包清单；
   - 勾选重业务扩展 → 叠加 `templates/modules/heavy-business/`，配置 `DATA001` 受保护业务表清单。
3. **落盘工程底座能力选型（模式 A / 模式 A+B）**：
   - 将 Step 2 用户确认的工程底座能力清单、拍板方案、关键验收边界及当前状态（`蓝图规划` 或 `已落地`）写入 `docs/architecture.md` 的 `{{SLOT_ENGINEERING_CAPABILITIES}}`；
   - 若用户选择了 **模式 A+B** 并指定了本次同步落地的能力：先明确列出拟安装的新依赖与拟改动文件并获确认，再按选定方案接入最小可运行脚手架（例如挂载开发态 API 文档 + 离线导出入口、接入前端契约生成脚本与唯一传输适配层、配置后端热重载白名单等），同步把真实入口登记到 `.agent/code-map.md`、将本地命令与调试端点登记到 `docs/runbooks/local-dev.md`（`{{SLOT_EXTRA_ENDPOINTS}}`），并将 `docs/architecture.md` 中对应能力状态改为 `已落地`。
4. **填充全部 `{{SLOT_*}}` 插槽**：
   - 将项目名称、一句话架构简介、实际前端/后端目录名、实际检查命令、能力选型表与本地端点全部替换为真实值；
   - 根据用户在 Step 2 勾选的规则包，从 `references/rule-catalog.md` 将对应红线条款填入 `AGENTS.md` 与 `.agent/engineering.md`，并同步开启 `scripts/rules.config.mjs` 中对应的布尔开关与扫描路径；
   - **自检零残留**：运行全文检索确认生成后的项目文档与配置中**不再残留任何未替换的 `{{SLOT_` 字符串**。

### Step 4: 存量项目接入的特殊保护（仅限已有代码仓库）

对已有代码的存量项目接入静态门禁时：
- 先运行 `node scripts/check-rules.mjs`（及 `node scripts/check-browser-rules.mjs`）扫描现状；
- 对暂不在本次重构范围内的历史遗留违规（如少量历史裸请求或存量硬删除），**不要擅自大改业务代码，也严禁按整个目录豁免**——在 `scripts/rules.config.mjs` 的 `exceptions` 中按 **`{ rule, file, code, count, reason }`** 精确锁定存量现场，让门禁先对“任何新增违规”立即生效（后续每清掉一处存量，`RULES002` 会自动提醒同步移除例外）。

### Step 5: 启用钩子与真机自检（未实跑通过不得宣称完成）

1. 若目标目录已是 Git 仓库，执行 `git config core.hooksPath .githooks` 并确保 `.githooks/pre-commit` 具备可执行权限（`chmod +x .githooks/pre-commit`）；若尚未 `git init`，在交付说明中明确提示启用命令。
2. **必须实际执行**：
   - `node scripts/check-rules.mjs`
   - 若启用了 `browser-testing`：执行 `node scripts/check-browser-rules.mjs` 与 `node tests/browser/cli.mjs --help`、`node tests/browser/cli.mjs --list`（若项目已装 `@playwright/test`，进一步实跑一条 `mocked` 示例用例确认全绿）。
   - `git diff --check`（若在 Git 仓库内）检查无空白错误或换行符异常。
3. 向用户汇报：已启用的模块与规则编号清单、关键入口文件链接、实际执行通过的检查命令，以及需要用户后续按业务演进维护的登记表位置。

---

## Ongoing Maintenance Rules (日常开发与规范演进)

当项目已接入本规范体系，后续进入日常需求开发或规范调整时：

1. **实时同步规范，杜绝文档滞后制造冲突屎山**：每次新增/重构入口、公共组件、数据表、环境变量或运行命令，在完成代码的同时主动更新 `.agent/code-map.md`、共享组件登记表、`docs/database.md` 或 `docs/runbooks/local-dev.md`。
2. **保护全局红线与门禁严肃性**：修改、放宽或删除 `AGENTS.md` 红线条款与 `scripts/*rules*.mjs` 门禁规则前，必须先向用户列出「拟改文件、原因与具体内容」，获明确同意后再修改；严禁为让检查变绿擅自扩白名单或加 `--no-verify`。
3. **任务过程归档闭环**：阶段设计入 `docs/design/`，已定暂缓需求入 `docs/features/backlog.md`，执行计划在 `docs/plans/active/`，验收后写报告入 `docs/plans/reports/` 并将计划 `mv` 移入 `docs/plans/completed/`、更新 `docs/plans/README.md` 索引；所有 `README.md` 与源码注释保持纯净，不写任务编号与过程流水账。

---

## Red Flags — 出现以下念头立即停止并纠正

| 错误念头（Rationalization） | 事实与正确做法 |
| --- | --- |
| “我直接把所有严格红线全塞进用户的 `AGENTS.md`，不用问了” | 不同用户与项目需要不同。除核心结构与「规范实时同步铁律」外，可选规则包必须先让用户确认选配。 |
| “先把模板拷过去，留几个 `{{SLOT_...}}` 让用户自己慢慢改” | 留下半成品占位符等于没完成初始化。必须结合探测与用户回答把路径、命令、规则开关一次性填实。 |
| “静态门禁脚本拷过去了，看着没语法错，不用跑了” | 未实跑验证不得宣称可用。必须现场运行 `check-rules.mjs`（及 `check-browser-rules.mjs` / `cli.mjs --list`）确认全绿。 |
| “把全部细节都写进 `AGENTS.md` 最省事” | 根 `AGENTS.md` 膨胀会导致后续 AI 注意力稀释。根文件只留路由表与核心红线（60~90 行），细则全部沉入 `.agent/*`。 |
| “代码重构先改这一个页面，其他页面以后再说” | 若项目开启了全量收口铁律，半吊子双轨并存是 AI 造屎山的根源——必须全仓盘点收口，或建立 `迁移/实测/删除` 三态台账追踪到底。 |
| “功能写完了就行，`.agent/code-map.md` 和组件登记表下次再更” | 规范滞后与代码起冲突会直接误导下一轮 AI。事实性索引与规范文档必须随代码同次交付实时更新。 |
| “`stack-presets.md` 里写了 `orval` 和 `shadcn/ui`，直接默认套上去得了” | `stack-presets.md` 仅为参考范例而非默认强推。必须结合目标项目的语言、框架、现有依赖自主思考后提出建议，由用户拍板。 |
| “用户选了模式 A（只建蓝图），我顺手帮他把依赖装了、脚手架也改了吧” | 严禁越权改业务代码或擅自装依赖。模式 A 只写规范与蓝图并标为 `蓝图规划`；模式 A+B 也须先确认新增依赖与改动范围再落地，且未落地项绝不标为 `已落地`。 |
