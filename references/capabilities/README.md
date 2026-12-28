# 工程底座能力建议字典（Capability Catalog）

本目录收录面向不同项目形态的**高价值工程底座能力建议**。与 [rule-catalog.md](<../rule-catalog.md>)（管“不能做什么”的红线与门禁）互补，本目录管**“建议项目具备哪些开箱提效、防腐化的工程底座能力”**。

---

## 一、 核心原则（AI 使用本目录时必守）

1. **只定能力契约，严禁写死具体组件/库名**：
   - 本目录只定义每项能力的**目标、适用/跳过条件、不可妥协的验收边界、门禁联动与选型思考维度**；
   - **严禁**把具体库名、UI 库或脚手架工具当作强制默认值硬塞给用户；AI 必须结合 Step 1 扫描到的语言、框架、现有依赖与项目规模，**自主思考并向用户提出 1~2 个惯用实现方案及取舍**，由用户拍板。
   - 如需参考具体技术栈的落地写法，可查阅 [stack-presets.md](<../stack-presets.md>)（**仅作参考范例，绝非默认强推**）。
2. **只推底座能力，不越界到业务功能**：
   - 本目录仅覆盖跨行业通用的工程底座与开发体验（DX）能力；具体业务模块（登录注册、RBAC、支付、业务审批等）归项目自身产品设计，不混入本字典。
3. **支持 A / A+B 两种交付深度（由用户选择）**：
   - **模式 A（规范与架构蓝图落地）**：把用户选定的能力、拍板方案与验收边界写入 `docs/architecture.md`（状态标为 `蓝图规划`）、`.agent/*` 与 `docs/runbooks/local-dev.md`，**不改动业务代码、不安装新依赖**；后续真正开发落地时再按“规范随代码实时同步铁律”更新状态为 `已落地`。
   - **模式 A+B（蓝图 + 最小可运行脚手架同步接线）**：在完成模式 A 的基础上，对用户点名“本次顺手落地”的能力，先明确列出拟增依赖与改动范围并获用户确认，再按确认方案接入最小可运行骨架，将 `docs/architecture.md` 中对应状态更新为 `已落地`，并实跑验证通过。
4. **按需读取，杜绝 20 题长问卷**：
   - AI 应先依据 Step 1 扫描结果判断项目形态，**只读取下方路由表对应的 2~3 个文件**，筛选出当前项目**尚未具备且最相关的 3~6 项能力**，连同结合当前技术栈思考出的推荐方案一次性呈现给用户勾/改/删。

---

## 二、 按项目形态的按需阅读与默认推荐组合

| 项目形态 | 必读能力文件 | 默认强烈推荐组合（给用户勾选确认） |
| --- | --- | --- |
| **前后端分离 Web 全栈** | [backend.md](<backend.md>)、[frontend.md](<frontend.md>)、[cross-stack.md](<cross-stack.md>) | **契约闭环标配三件套**（`CAP-BE-01` 运行时接口文档与契约单一源 + `CAP-FE-01` 基于契约自动生成请求代码 + `CAP-FE-02` 前端唯一 HTTP/流传输封装）+ `CAP-BE-02` 开发态热重载 + `CAP-BE-03` 启动自检/探针/优雅停机 + `CAP-BE-04` 统一错误与日志链路 + `CAP-FE-03/04` 交互防呆与原型沙箱 + `CAP-OPS-01` 根 `.env` 与单口部署 |
| **异构多服务 / AI 平台** | [backend.md](<backend.md>)、[frontend.md](<frontend.md>)（若有前端）、[cross-stack.md](<cross-stack.md>) | 在前后端分离组合基础上，重点加选 `CAP-BE-05` 外部依赖统一出口容错、`CAP-BE-06` 数据库设计与迁移治理、`CAP-OPS-02` 本地环境自检（`doctor`）与最小冒烟（`smoke`） |
| **桌面端 / 原生客户端**（如 WebView 混合或原生桌面） | [desktop-native.md](<desktop-native.md>)、[frontend.md](<frontend.md>)（若有前端）、[cross-stack.md](<cross-stack.md>) | `CAP-DT-01` IPC 唯一通道与跨端序列化对齐 + `CAP-DT-02` 系统凭据库安全存储 + `CAP-DT-03` 本地路径安全与系统操作恢复边界 + `CAP-FE-03/04` 交互防呆与原型沙箱 + `CAP-OPS-03` 多清单版本同步与发版检查（涉及多语言加选 `CAP-FE-05` i18n） |
| **宿主插件 / 浏览器扩展** | [plugin-extension.md](<plugin-extension.md>)、[cross-stack.md](<cross-stack.md>)（有复杂设置页可参考 [frontend.md](<frontend.md>)） | `CAP-PL-01` 宿主原生能力优先复用 + `CAP-PL-02` 多版本兼容收口适配层 + `CAP-PL-03` 隔离沙箱验证与生命周期清理 + `CAP-FE-03` 零术语用户友好配置文案 + `CAP-OPS-03` 多清单版本同步与发版检查 |
| **纯后端服务 / API 服务** | [backend.md](<backend.md>)、[cross-stack.md](<cross-stack.md>) | `CAP-BE-01` 运行时接口文档与契约单一源 + `CAP-BE-02` 开发态热重载 + `CAP-BE-03` 启动自检/探针/优雅停机 + `CAP-BE-04` 统一错误与日志链路 + `CAP-BE-06` 数据库治理 + `CAP-OPS-01/02` |
| **纯前端 / 静态应用** | [frontend.md](<frontend.md>)、[cross-stack.md](<cross-stack.md>) | `CAP-FE-02` 唯一传输封装（若调外部接口）+ `CAP-FE-03` 交互防呆 + `CAP-FE-04` 原型沙箱（按需加选 `CAP-FE-05` i18n） |

---

## 三、 能力落地后的目标项目归位约定

无论采用模式 A 还是模式 A+B，选定能力的产物**一律归入目标项目既有目录，不另造杂乱目录**：

- **选型结论、验收边界与落地状态（`蓝图规划` / `已落地`）** → `docs/architecture.md`
- **已落地能力的唯一入口路径** → `.agent/code-map.md`
- **已生效的约束细则** → `.agent/engineering.md` / `.agent/frontend-rules.md` / `.agent/server-rules.md`
- **本地开发命令与调试端点（如 API 文档 URL、刷新命令）** → `docs/runbooks/local-dev.md`
- **跨端契约文件（如 OpenAPI / Protobuf，仅落地时按需建）** → `contracts/`
- **静态门禁与自动化检查脚本** → `scripts/` 与 `scripts/rules.config.mjs`
