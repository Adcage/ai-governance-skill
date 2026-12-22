// ============================================================================
// 浏览器测试防散落与防回流静态门禁配置（scripts/browser-rules.config.mjs）
// 原则：
// 1. 全仓所有真实浏览器驱动与连点测试必须收口在 tests/browser/ 唯一入口；
// 2. 确需在 tests/browser/ 外使用 Playwright（如离线构建期生成图标资源），
//    必须精确登记到具体文件路径并写明原因，严禁目录级豁免。
// ============================================================================

export default {
  browserRoot: 'tests/browser',
  officialConfig: 'tests/browser/playwright.config.ts',

  // 严禁回流的旧目录名（即使空目录也视为回流入口）
  legacyPaths: [
    'tests/e2e',
    'scripts/qa',
    'docs/qa',
    'docs/plans/reports/scripts',
  ],

  // 严禁在 package.json 恢复的旧脚本键名或前缀
  legacyScriptNames: ['test:e2e', 'pretest:e2e', 'verify:pages'],
  legacyScriptPrefixes: ['qa:'],

  // 用例中禁止硬编码的本地端口（目标统一由 CLI --base-url 或根目录 .env 控制）
  forbiddenHardcodedPorts: [3000, 3100, 4173, 5173, 8080],

  // 精确到文件的非测试浏览器驱动例外（如：[{ file: 'scripts/gen-icons.mjs', reason: '离线生成图标' }]）
  driverExceptions: [],
};
