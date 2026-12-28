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
2. **尊重用户习惯，选配而非强加；推荐能力说人话、不写死组件**：不同开发者与不同项目形态（Web 全栈、异构多服务、桌面应用、宿主插件/浏览器扩展、纯后端等）差异很大。**除了核心文档结构与「规范随代码实时同步铁律」外，编码习惯类约束与工程基础设施建议必须先用通俗易懂的话向用户说明清楚，经用户确认后再落地**。推荐工程能力（如后端在线接口文档、前端按接口文档自动生成请求代码、开发态热重载、桌面端 IPC 收口、多语言等）时，**绝不写死具体组件/库名**——必须结合当前技术栈自主思考并提出 1~2 个主流方案及取舍，由用户拍板（[references/stack-presets.md](<references/stack-presets.md>) 仅为参考范例，绝非默认强推）。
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

### Step 2: 用通俗清晰的话向用户确认「项目规范 + 工程基础设施」选配

先在内部阅读本技能目录下的 `references/rule-catalog.md`（治理约束与门禁）及 `references/capabilities/README.md`（**只按 Step 1 识别出的项目形态按需读取对应的 2~3 个子文件**）。

> **向用户提问时的表达纪律（强制说人话）**：
> - **说清楚每一项的实际效果和区别**：每项建议用大白话说明“做什么、打开后有什么好处、选不同选项实际会发生什么”，让用户一眼就能拍板，不要让用户猜；
> - **严禁把内部代号和编号甩给用户**：提问时**绝对不要**出现“模式 A / 模式 B / 方案 A / Pack A~F / `FE001` / `DATA001` / `frontend-web` 模块”这类只有看模板源码才懂的内部标签（门禁编号只在配置文件和最终交付汇总中列出）；
> - **先给按项目量身定制的推荐默认值**：结合 Step 1 的扫描结果，把最贴合当前项目的默认推荐项整理成一份简明清单，用户可直接回复“按推荐来”或挑着增删，不要甩出密密麻麻的专业术语大表单。

按以下 5 组主题组织清晰的选配确认（与当前项目无关的分组自动跳过）：

1. **项目结构、技术栈与统一检查入口**：
   - 确认包含哪些端（例如：Web 前后端分离 / 带独立异步 Worker 的多服务 / 桌面应用 / 宿主插件或浏览器扩展 / 纯前端 / 纯后端）。
   - 若含后端 HTTP 接口：默认约定后端业务路由统一挂在 `/api` 前缀下，前端开发代理与生产反代均原样透传 `/api`（不做路径剥离）；**顺带询问用户是否需要接口版本前缀（如 `/api/v1`）**（通常在有移动端 App、桌面客户端或对外开放多版本 API 时才需要，纯 Web 同步发版项目一般直接用 `/api` 即可）。
   - 统一开发与检查命令放在根目录 **`Makefile`**（多语言项目推荐）还是 **`package.json` scripts**（Node/TS 项目推荐）。
2. **前端开发规范、原型预览与浏览器实测**（无前端项目自动跳过）：
   - **前端组件分层与防呆规范**：把基础组件、业务组件、页面三层拆开并维护共享组件清单；所有请求走统一封装入口，禁页面里到处裸调 `fetch`/`axios`；报错展示可读中文原因、按钮防重提交、高风险操作二次确认；视觉原型单独放在 `design-demos/` 并支持开发态 `/demo` 预览，不混进正式源码和 `docs/`。
   - **按需补充**：是否要求 PC 与移动端页面共用同一套业务逻辑（不复制两套逻辑）？是否要求列表筛选“一个概念一个独立筛选框”（不搞单框混搜）？
   - **统一浏览器连点验收框架**：是否接入 `/tests/browser/` 统一入口（复用本机 Edge/Chrome，支持连真实服务和纯前端 Mock 两种模式，截图和报错诊断统一收口在 `.tmp/browser/`，防止 AI 在仓库到处散落临时 Playwright 脚本）。
3. **日常代码质量与防代码腐化习惯**（向用户确认哪些写入项目规范）：
   - **改公共代码就全仓收口，不留新旧两套并存**（强烈推荐：替换公共组件、升级底座或改通用口径时，先全仓搜出所有同类位置一次性替换，旧代码验证后当场删除，绝不“改一处留十处”或另建 `xxxV2`）。
   - **公共能力统一底座**：统一网络请求与错误格式、统一服务端分页与排序白名单、统一事务与状态锁、外部接口调用统一超时与重试、模糊搜索统一安全转义。
   - **配置与日志收口**：全项目只在根目录放唯一一份 `.env`（禁止子目录散落 `.env`）；热重载只监听自身源码目录并排除 `.worktrees` 防反复重启；是否开启代码静态检查强制拦截业务代码里散落的调试打印（`console.log`、`fmt.Println`、`print`、`println!` 等；统一脱敏日志规范本身默认写入项目规范）。
   - **可选进阶项**：是否要求开发接口时同步加监控指标埋点？是否有将来要单独拆出来跨项目复用的核心算法/引擎包（做物理分包隔离、禁止依赖宿主框架）？
4. **重业务数据安全、长任务验证与项目专属底线**：
   - **重业务唯一写入口与防误删保护**：核心写操作统一收口到登记在册的唯一业务模块，禁止多入口各自改表；把核心台账/流水表列入保护清单，禁止代码里直接物理硬删除（改走软删除、作废或冲红）；配套整理业务口径与数据库说明文档。
   - **长任务交付前全量集成测试**：跨模块改造、改表迁移或大重构在交付前，必须在隔离测试库跑通全量集成测试（绝不连生产库）。
   - **项目专属硬底线**：询问用户本项目是否还有 1~3 条必须写进全局红线的业务或安全要求（例如资金冻结结算流程、多语言文案键必须 100% 对齐、桌面端系统安全限制等）。
5. **推荐补充的工程基础设施（结合当前技术栈自主提案）**：
   - 从 `references/capabilities/` 挑出当前项目**还没做、但最值得补的 3~6 项基础设施**（例如前后端分离项目默认推荐：后端提供开发态在线接口文档并统一契约源、前端按接口文档自动生成请求代码与类型、前端封装唯一的 HTTP/实时流请求入口、后端开发态改代码/`.env` 自动重启；桌面端默认推荐：前端统一 IPC 调用封装、敏感凭据存系统凭据库、多文件版本号同步校验等；插件/扩展默认推荐：优先复用宿主原生能力、多版本兼容收口到适配层、本地隔离沙箱调试等）。
   - **针对每一项由你结合项目实际技术栈思考后给出 1~2 个主流实现方案和各自优缺点**，用大白话说明供用户勾/改/删（绝不生搬硬套固定库名）。
   - **用直白的话向用户确认本次做到哪一步**：
     - **只先写进规范与架构规划文档**：把确认好的方案、验收标准记入 `docs/architecture.md`（标为「待落地」）和 `.agent/` 规范，**本次不改业务代码、不装新依赖**，等后面正式开发时再照着做；
     - **写进规范的同时，顺手把选中的几项搭出最小可运行代码**：先列清楚准备新增哪些依赖、改哪些文件，经你确认后直接把最小骨架接通并跑通验证（在 `docs/architecture.md` 标为「已落地」）。

### Step 3: 拷贝装配模板、落盘能力规划/脚手架并彻底消除占位槽位

对照 `references/rule-catalog.md`、`references/capabilities/` 与 `references/stack-presets.md`（仅供参考范例）执行装配：

1. **基础层铺设**：拷贝 `templates/base/` 到目标项目（若是存量项目，绝对不要直接覆盖已有 `README.md`、`.gitignore` 或文档，必须合并增量内容并保留用户既有成果）。
2. **可选模块叠加**：
   - 勾选前端规范与原型沙箱 → 叠加 `templates/modules/frontend-web/`，并在 `AGENTS.md` 路由表登记 `.agent/frontend-rules.md` 与 `design-demos/README.md`；若项目用 Vite，将 `scripts/vite-design-demos-plugin.mjs`（附带 `vite-design-demos-plugin.d.mts` 类型声明）接入 `vite.config.*`（仅 `serve` 开发态生效）；
   - 勾选浏览器连点框架 → 叠加 `templates/modules/browser-testing/`，在根 `package.json` 或 `Makefile` 暴露唯一入口 `test:browser`（`node tests/browser/cli.mjs`）并在 `check-rules` 链路串联 `node scripts/check-browser-rules.mjs`；
   - 勾选异构多服务/异步 Worker → 叠加 `templates/modules/multi-service-worker/`，配置 `ARCH001` / `ARCH002` 目录与禁引包清单；
   - 勾选重业务扩展 → 叠加 `templates/modules/heavy-business/`，配置 `DATA001` 受保护业务表清单。
3. **落盘工程基础设施选型（按用户确认的落地深度执行）**：
   - 将 Step 2 用户确认的工程能力清单、拍板方案、验收标准及当前状态（`待落地（规划中）` 或 `已落地`）写入 `docs/architecture.md` 的 `{{SLOT_ENGINEERING_CAPABILITIES}}`；
   - 若用户要求**顺手把选中的几项搭出最小可运行代码**：先明确列出拟安装的新依赖与拟改动文件并获确认，再按选定方案接入最小可运行骨架（例如挂载开发态接口文档与离线导出入口、接入前端契约生成脚本与唯一请求适配层、配置后端热重载白名单等），同步把真实入口登记到 `.agent/code-map.md`、将本地命令与调试端点登记到 `docs/runbooks/local-dev.md`（`{{SLOT_EXTRA_ENDPOINTS}}`），并将 `docs/architecture.md` 中对应状态改为 `已落地`。
4. **填充全部 `{{SLOT_*}}` 插槽**：
   - 将项目名称、一句话架构简介、实际前端/后端目录名、实际检查命令、能力选型表与本地端点全部替换为真实值；
   - 根据用户在 Step 2 勾选的规范项，从 `references/rule-catalog.md` 将对应条款填入 `AGENTS.md` 与 `.agent/engineering.md`，并同步开启 `scripts/rules.config.mjs` 中对应的布尔开关与扫描路径；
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
| “直接问用户选不选模式 A、模式 B、Pack C、FE001，省字又专业” | 严禁把内部字母代号、门禁编号或模板目录名直接甩给用户。提问必须说人话，把每一项的实际效果和区别讲清楚。 |
| “用户只要求先写进规范规划，我顺手帮他把依赖装了、脚手架也改了吧” | 严禁越权改业务代码或擅自装依赖。仅写规范规划时不动业务代码并标为 `待落地（规划中）`；同步搭脚手架时也须先确认新增依赖与改动范围再落地，未落地项绝不标为 `已落地`。 |
