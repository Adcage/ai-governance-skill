# AI Project Governance Skill (`ai-project-governance`)

一套面向 AI 辅助软件工程的**项目规范初始化与防腐化治理技能（内置完整可运行静态模板 + 静态门禁引擎 + 真实浏览器连点薄框架）**。

本仓库采用 **「AI 交互式引导选配 + 内嵌零依赖静态项目骨架」** 双合一架构：
- **不绑定死板技术栈**：无论是 Web 前后端分离、Go + Python + Web 异构系统、桌面原生/混合应用、宿主插件/浏览器扩展还是纯后端服务，均可通过模块化选配快速接入；
- **尊重不同开发者习惯，推荐能力说人话、不写死组件**：初始化时由 AI 先探测工程现状与已有能力，再用通俗清晰的话按项目形态向用户确认治理规则与工程基础设施建议（如前后端分离默认推荐后端在线接口文档、前端按文档自动生成请求代码、唯一 HTTP 请求封装、开发态热重载；桌面端推荐 IPC 统一收口与系统凭据库；插件推荐优先复用宿主原生能力等），**具体组件/库名由模型结合项目技术栈自主思考推荐、用户拍板**，支持「仅写入规范与规划文档」或「写入规范并顺手搭好基础脚手架」；
- **杜绝规范与代码脱节**：强制确立「规范文档随代码实时同步更新与冲突止损」底线，配合零误报静态门禁与 `.githooks/pre-commit`，防止长期迭代后代码与文档双双腐化。

---

## 一、 核心设计哲学

1. **渐进式阅读路由（防上下文爆炸）**：根目录 `AGENTS.md` 保持 60~90 行高信噪比，只做任务强制阅读路由与全局红线；专题细则全部下沉 `.agent/`。
2. **唯一真相、唯一通道、唯一写口**：用 `.agent/code-map.md`、共享组件登记表、唯一写入口表及契约代码生成锁死边界，防止 AI 在业务层到处复写平行逻辑。
3. **反屎山 · 全量收口与实时同步**：提供全量收口纪律（严禁“改一处留十处”的新旧双轨并存，旧实现验证后当场退役清零），并要求每次代码结构变更实时同步 `.agent/*` 与 `docs/*`。
4. **生命周期四态物理隔离**：
   - `README.md` 与源码注释：只留长期有效说明与设计不变量，禁写任务号与开发流水账（`COMMENT001`）；
   - `docs/` 五层体系：`architecture.md`（目标蓝图）+ `design/`（专题设计）+ `features/backlog.md`（已定暂缓池）+ `plans/{active,completed,reports}/`（任务流转闭环）+ `runbooks/`（操作手册），由 `DOC001/002` 守护；
   - `design-demos/`：界面视觉与可点交互原型唯一隔离沙箱，配套 Vite 开发态 `/demo` 自动索引预览插件；
   - `.agent-memory/`：真实环境与工具链踩坑经验索引，与现行规范解耦。
5. **开箱即用的跨平台静态门禁与 `/tests/browser/` 浏览器连点薄框架**：
   - `scripts/check-rules.mjs`：纯 Node 标准库即可运行（零 npm 依赖 Day-0 直接可用），配置驱动支持 `ENV001`（根目录唯一 `.env`）、`DOC001/002`、`COMMENT001`、`LOG001`、`FE001~003`、`ARCH001/002`、`DATA001`、`SEARCH001/002` 与 `RULES001/002`（存量精确例外自清理）；
   - `tests/browser/` + `scripts/browser-rules.mjs`：统一真实浏览器连点操作入口（默认复用本机 Edge/Chrome 免重复下载 Chromium，内置 `live`/`mocked` 双 fixture、`.tmp/browser/<run-id>/` 检查点与失败自动取证，配合 `BROWSER001/002` 严防 AI 到处散落临时 Playwright 脚本）。

---

## 二、 仓库目录结构

```text
ai-governance-skill/
├── SKILL.md                                  # AI 技能主指令（探测 -> 提问选配 -> 装配填槽 -> 自检闭环）
├── README.md                                 # 仓库说明文档
├── references/
│   ├── rule-catalog.md                       # 全量可选规则模块字典（含可直接拼装的规范文本块与门禁配置）
│   ├── capabilities/                         # 技术栈无关的工程基础设施能力建议字典（不写死组件，支持仅规划或同步搭骨架）
│   │   ├── README.md                         # 总原则与按项目形态默认推荐组合表
│   │   ├── backend.md                        # 后端能力建议（API文档、热重载/配置重载、探针、数据库治理等）
│   │   ├── frontend.md                       # 前端能力建议（契约代码生成、唯一传输、交互防呆、i18n、原型沙箱）
│   │   ├── desktop-native.md                 # 桌面/客户端能力建议（IPC 收口、Keyring、路径/恢复安全、构建缓存）
│   │   ├── plugin-extension.md               # 插件/扩展能力建议（宿主能力复用、版本兼容层、隔离沙箱验证）
│   │   └── cross-stack.md                    # 跨端通用能力建议（根 .env、doctor/smoke、多清单版本同步、验证分层）
│   └── stack-presets.md                      # 常见技术栈插槽与落地参考范例（仅作示例，非强制）
├── templates/
│   ├── base/                                 # 任何项目通用的核心底座骨架 + 跨平台 check-rules.mjs 门禁
│   └── modules/
│       ├── frontend-web/                     # 前端三层组件规范 + design-demos/ + Vite /demo 预览插件
│       ├── browser-testing/                  # /tests/browser/ 真实浏览器连点薄框架 + BROWSER001/002 门禁
│       ├── multi-service-worker/             # 异构服务/异步 Worker/可插拔纯核心引擎包规范
│       └── heavy-business/                   # 重业务唯一写入口表 + 业务口径/数据库文档 + 用户图文教程目录
└── self-test/
    └── verify-all.mjs                        # 真机沙箱端到端自测套件（自动校验门禁正反例、/demo 插件与浏览器连点）
```

---

## 三、 安装与使用方式

### 方式 1：作为 Agent Skill 安装使用（推荐）

可通过 `skills` CLI 一键全局安装到各类 Agent 工具，或直接克隆到技能目录：

```bash
# 使用 skills CLI 全局安装（自动适配 Claude Code / Codex / Cursor / Antigravity 等）
npx skills add Adcage/ai-governance-skill -g

# 或直接克隆到 ~/.dsh/skills/（以及 ~/.claude/skills/、~/.agents/skills/）
git clone https://github.com/Adcage/ai-governance-skill.git ~/.dsh/skills/ai-project-governance
```

随后在任意新建或存量项目中对 AI 说：
> “用 `ai-project-governance` 帮我初始化这个项目的 AI 开发规范体系”

AI 会自动扫描当前目录、向你确认需要开启的规则模块，并完成全套文档、静态门禁与 Git Hook 装配。

### 方式 2：手动拷贝静态模板

直接将 `templates/base/` 下的文件复制到新项目根目录，按需叠加 `templates/modules/<module>/`，再全局搜索替换 `{{SLOT_...}}` 槽位并执行：

```bash
git config core.hooksPath .githooks
node scripts/check-rules.mjs
```

---

## 四、 维护模板与运行全链路真机自测

每次修改 `templates/` 下的脚本、门禁或 `/tests/browser/` 薄框架后，可在本地运行内置沙箱自测脚本（测试在操作系统临时目录内执行，不会污染本仓库工作树）：

```bash
# 基础自测（校验模板完整性、全部静态门禁正反例、RULES002 自清、/demo 预览服务与 browser CLI 选择器）
node self-test/verify-all.mjs

# 若本机或环境已安装 @playwright/test，会自动额外拉起真实 Edge/Chrome 跑通 live & mocked 浏览器连点与截图取证
```
