// ============================================================================
// 项目静态门禁配置（scripts/rules.config.mjs）
// 原则：
// 1. 只开启能 100% 静态准确识别的物理红线；
// 2. 修改门禁开关、受保护范围或例外清单必须说明原因并经用户确认；
// 3. 存量兼容例外按 { rule, file, code, count, reason } 精确锁定，禁止目录级豁免；
//    存量违规修复后 RULES002 会强制要求同步移除失效例外。
// ============================================================================

export const allow = (rule, file, code, reason, count = 1) => ({
  rule,
  file,
  code,
  count,
  reason,
});

export default {
  // 全局忽略的目录名（不进入任何源码/环境扫描）
  ignoreDirs: [
    '.git',
    '.worktrees',
    'worktrees',
    '.tmp',
    'logs',
    'node_modules',
    'dist',
    'build',
    'target',
    'coverage',
    '.venv',
    '__pycache__',
    'playwright-report',
    'test-results',
  ],

  // 允许放置环境变量示例模板的相对路径模式（ENV001 放行）
  allowedEnvTemplates: [
    '.env.example',
    'configs/.env.example',
    'configs/.env.storage.example',
  ],

  // 规则开关（初始化时按项目选配模块开启）
  rules: {
    // --- 基础必选包 ---
    ENV001: true,      // 严禁子目录出现 .env* 文件（强制根目录唯一 .env）
    DOC001: true,      // 严禁 docs/ 下出现 .html/.htm 原型（一律放 design-demos/）
    DOC002: true,      // 严禁 docs/ 下出现 docs/superpowers 等平行目录或散落测试脚本
    COMMENT001: true,  // 严禁源码注释混入 Task 1.2 / Step 3 等开发流水账编号
    LOG001: false,     // 严禁前后端/桌面端业务源码绕过唯一 Logger 裸写 console.log / fmt.Print* / print() / println! / dbg!
    RULES001: true,    // 校验例外配置合法性（必填 reason / count）
    RULES002: true,    // 存量违规减少或删除后，强制同步清理陈旧例外

    // --- 前端模块包（启用 frontend-web 时置为 true） ---
    FE001: false,      // 业务层禁止裸调 fetch / axios / EventSource / WebSocket
    FE002: false,      // 页面与业务组件禁止跨层直引底层无头 UI 原语
    FE003: false,      // 前端正式源码禁止 import design-demos/

    // --- 架构解耦选配包（启用 multi-service-worker 或核心引擎隔离时置为 true） ---
    ARCH001: false,    // 跨进程/服务依赖黑名单（如 Worker 零端口、零直连 DB/外部 SDK）
    ARCH002: false,    // 纯核心引擎包零宿主耦合（禁止反向依赖宿主包与传输协议）

    // --- 重业务与搜索安全选配包（启用 heavy-business 时按需置为 true） ---
    DATA001: false,    // 核心业务表禁止源码物理硬删除（DELETE / TRUNCATE / .delete()）
    SEARCH001: false,  // 禁止对 JSONB 列直接 ::text ILIKE/LIKE
    SEARCH002: false,  // 禁止服务端 SQL 直接手拼未转义的 %${...}% 模糊匹配
  },

  // COMMENT001 & LOG001 扫描的业务源码根目录（不扫 docs/、tests/、scripts/）
  codeDirs: ['src', 'web/src', 'client/src', 'server', 'worker/src', 'shared', 'cmd', 'internal', 'pkg', 'src-tauri/src', 'crates'],

  // LOG001 允许直接操作底层标准输出/console 的唯一 Logger 封装或 CLI 入口路径前缀
  trustedLoggerPaths: [
    'web/src/lib/logger',
    'client/src/lib/logger',
    'client/src/utils/logger',
    'server/internal/observability/',
    'server/platform/common/',
    'worker/src/runtime/logging.py',
  ],

  // 前端规则路径配置（启用 FE001~003 时按实际前端目录填写，如 web/src 或 client/src）
  frontend: {
    srcDir: 'web/src',
    // FE001 扫描范围（或自动按 srcDir 下除 trustedApiPaths 外扫描）
    businessDirs: ['web/src/pages', 'web/src/components', 'web/src/hooks'],
    // 允许封装底层 HTTP / SSE 的唯一可信文件或目录前缀
    trustedApiPaths: ['web/src/api/'],
    // FE002 受限目录（仅允许 components/ui/ 直接导入 uiPrimitives）
    uiGuardDirs: ['web/src/pages', 'web/src/components/business'],
    uiPrimitives: ['@radix-ui/'],
  },

  // ARCH001 / ARCH002 边界策略（启用时按实际架构配置）
  architecture: {
    ARCH001: [
      // 示例：Python Worker 零端口、零直连 DB/Redis、零绕过出口网关
      {
        name: 'Worker 物理边界',
        targetDirs: ['worker/src'],
        dependencyFiles: ['worker/pyproject.toml'],
        forbiddenPackages: [
          'psycopg', 'psycopg2', 'asyncpg', 'sqlalchemy', 'sqlmodel',
          'redis', 'aioredis', 'valkey',
          'fastapi', 'flask', 'django', 'uvicorn', 'starlette', 'aiohttp.web',
          'openai', 'anthropic', 'google-genai', 'google.genai',
        ],
        forbiddenCodePatterns: [
          { pattern: '\\bgrpc(?:\\.aio)?\\.server\\s*\\(', reason: '严禁在 Worker 内创建 gRPC 服务端暴露端口' },
        ],
      },
    ],
    ARCH002: [
      // 示例：纯核心引擎包零宿主依赖
      {
        name: '纯核心引擎包隔离',
        targetDirs: ['worker/src/core_engine'],
        dependencyFiles: [],
        forbiddenPackages: ['aio_pika', 'grpc', 'host_worker'],
        forbiddenCodePatterns: [],
      },
    ],
  },

  // DATA001 & SEARCH001/002 后端扫描配置
  backend: {
    srcDirs: ['server'],
    trustedSearchHelperPaths: ['server/common/utils/search-filter.ts'],
    // 受保护的核心业务表名（支持下划线表名与代码中对应的 camelCase Schema 变量名）
    protectedTables: [
      // 'orders',
      // 'ledger_transactions',
    ],
  },

  // 存量兼容例外清单（只减不增；新项目保持为空数组 []）
  exceptions: [
    // allow('FE001', 'web/src/pages/HealthProbe.tsx', "fetch('/healthz')", '未登录静态探活检查，不经业务鉴权管道'),
  ],
};
