#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT = path.resolve(THIS_DIR, '..');

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDirRecursive(s, d);
    else if (entry.isFile()) fs.copyFileSync(s, d);
  }
}

function replaceSlotsInDir(dir, replacements) {
  const textExts = new Set(['.md', '.mjs', '.js', '.ts', '.tsx', '.json', '.html', '.example', '']);
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      replaceSlotsInDir(full, replacements);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (!textExts.has(ext) && !entry.name.endsWith('.example')) continue;
      let content = fs.readFileSync(full, 'utf8');
      let changed = false;
      for (const [k, v] of Object.entries(replacements)) {
        if (content.includes(k)) {
          content = content.replaceAll(k, v);
          changed = true;
        }
      }
      if (changed) fs.writeFileSync(full, content, 'utf8');
    }
  }
}

function findRemainingSlots(dir, hits = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.tmp' || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) findRemainingSlots(full, hits);
    else if (entry.isFile() && /\.(?:md|mjs|ts|json|example)$/iu.test(entry.name)) {
      const text = fs.readFileSync(full, 'utf8');
      if (text.includes('{{SLOT_')) hits.push(full);
    }
  }
  return hits;
}

function spawnAsync(cmd, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
}

function findAvailablePlaywrightCli() {
  if (process.env.PLAYWRIGHT_CLI_PATH && fs.existsSync(process.env.PLAYWRIGHT_CLI_PATH)) {
    return process.env.PLAYWRIGHT_CLI_PATH;
  }
  const localCli = path.join(SKILL_ROOT, 'node_modules', '@playwright', 'test', 'cli.js');
  if (fs.existsSync(localCli)) return localCli;

  // 自动探测同级工作区已安装的 @playwright/test（不硬编码任何具体项目名称）
  const parentDir = path.resolve(SKILL_ROOT, '..');
  try {
    for (const entry of fs.readdirSync(parentDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === path.basename(SKILL_ROOT)) continue;
      for (const sub of [
        ['node_modules', '@playwright', 'test', 'cli.js'],
        ['web', 'node_modules', '@playwright', 'test', 'cli.js'],
        ['client', 'node_modules', '@playwright', 'test', 'cli.js'],
      ]) {
        const candidate = path.join(parentDir, entry.name, ...sub);
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  } catch {
    // 无权限读取父目录时静默跳过真浏览器阶段
  }
  return null;
}

async function runHttpTests(createDesignDemosMiddleware, demosDir) {
  const middleware = createDesignDemosMiddleware({ demosDir, mountPrefix: '/demo' });
  const server = http.createServer((req, res) => {
    middleware(req, res, () => {
      if (req.url === '/') {
        res.statusCode = 200;
        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.end('<!doctype html><html><head><title>Sandbox Live App</title></head><body><h1>Sandbox App Ready</h1></body></html>');
        return;
      }
      if (req.url === '/crash') {
        res.statusCode = 200;
        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.end('<!doctype html><html><body><h1>Crash Page</h1><script>console.error("SIMULATED_CONSOLE_ERROR");</script></body></html>');
        return;
      }
      res.statusCode = 404;
      res.end('Not Found');
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. /demo 索引页
    const idxRes = await fetch(`${baseUrl}/demo`);
    assert.equal(idxRes.status, 200);
    const idxHtml = await idxRes.text();
    assert.ok(idxHtml.includes('example-preview'), '/demo index should list example-preview');

    // 2. /demo/example-preview -> 302 redirect
    const redirRes = await fetch(`${baseUrl}/demo/example-preview`, { redirect: 'manual' });
    assert.equal(redirRes.status, 302);
    assert.equal(redirRes.headers.get('location'), '/demo/example-preview/');

    // 3. /demo/example-preview/ -> 200 HTML
    const demoRes = await fetch(`${baseUrl}/demo/example-preview/`);
    assert.equal(demoRes.status, 200);
    const demoHtml = await demoRes.text();
    assert.ok(demoHtml.includes('Design Demos 隔离预览沙箱'));

    // 4. 路径穿越拦截
    const traversalRes = await fetch(`${baseUrl}/demo/example-preview/..%2F..%2FAGENTS.md`);
    assert.ok(traversalRes.status === 403 || traversalRes.status === 404, 'path traversal must be blocked');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function main() {
  console.log('==> [1/5] Preparing isolated sandbox in OS temp directory...');
  const sandboxDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-gov-skill-test-'));

  try {
    // 校验工程基础设施能力建议字典完整性且不残留内部字母代号/晦涩编号
    const opaqueLabelPattern = /模式\s*A|模式\s*B|A\+B|方案\s*A|方案\s*B|Pack\s*[A-F]|CAP-[A-Z]+-[0-9]+|形态\s*[AB]|参考示例\s*[AB]/u;
    for (const capFile of [
      'README.md',
      'backend.md',
      'frontend.md',
      'desktop-native.md',
      'plugin-extension.md',
      'cross-stack.md',
    ]) {
      const capPath = path.join(SKILL_ROOT, 'references', 'capabilities', capFile);
      assert.ok(fs.existsSync(capPath), `缺少能力建议字典文件: ${capPath}`);
      const capText = fs.readFileSync(capPath, 'utf8');
      assert.equal(opaqueLabelPattern.test(capText), false, `能力字典不应残留晦涩内部代号: ${capPath}`);
    }
    for (const docRel of ['README.md', 'references/rule-catalog.md', 'references/stack-presets.md']) {
      const docText = fs.readFileSync(path.join(SKILL_ROOT, docRel), 'utf8');
      assert.equal(opaqueLabelPattern.test(docText), false, `说明文档不应残留晦涩内部代号: ${docRel}`);
    }
    const skillText = fs.readFileSync(path.join(SKILL_ROOT, 'SKILL.md'), 'utf8');
    assert.equal(/模式\s*A\+B|A\+B|CAP-[A-Z]+-[0-9]+/u.test(skillText), false, 'SKILL.md 不应残留模式 A+B 或 CAP- 内部编号');

    // 铺设 base + 全部 4 个可选模块
    copyDirRecursive(path.join(SKILL_ROOT, 'templates', 'base'), sandboxDir);
    for (const modName of ['frontend-web', 'browser-testing', 'multi-service-worker', 'heavy-business']) {
      copyDirRecursive(path.join(SKILL_ROOT, 'templates', 'modules', modName), sandboxDir);
    }
    assert.ok(
      fs.existsSync(path.join(sandboxDir, 'scripts', 'vite-design-demos-plugin.d.mts')),
      'frontend-web 模块应包含 vite-design-demos-plugin.d.mts 类型声明',
    );

    replaceSlotsInDir(sandboxDir, {
      '{{SLOT_PROJECT_NAME}}': 'DemoGovApp',
      '{{SLOT_PROJECT_SUMMARY}}': '用于全链路验证 AI 规范模板开箱即用性的沙箱工程。',
      '{{SLOT_EXTRA_ROUTES}}': '| 写前端页面与组件 | [前端规范](<.agent/frontend-rules.md>) |\n| 跑真实浏览器验收 | [浏览器测试说明](<tests/browser/README.md>) |',
      '{{SLOT_SELECTED_REDLINES}}': '4. **全量收口铁律**：同类组件或底座改造必须全仓替换，严禁新旧双轨并存。',
      '{{SLOT_CHECK_CMD}}': 'npm run check',
      '{{SLOT_RULES_CHECK_CMD}}': 'npm run check:rules',
      '{{SLOT_HOOKS_INSTALL_CMD}}': 'npm run hooks:install',
      '{{SLOT_TOP_LEVEL_DIRS}}': '| `web/` | 前端应用 | 走统一 API 通道 |\n| `server/` | 后端控制面 | 唯一数据库所有者 |',
      '{{SLOT_CORE_MODULES}}': '| HTTP 统一请求 | `web/src/api/http.ts` | 禁止业务层裸调 fetch |',
      '{{SLOT_ENGINEERING_CAPABILITIES}}': '| 运行时接口文档与统一契约源 | 框架原生 OpenAPI + 离线导出 | 开发态在线调试、生产关闭 | `待落地（规划中）` |',
      '{{SLOT_EXTRA_COMMANDS}}': '| 运行真实浏览器连点验收 | `npm run test:browser -- --list` |',
      '{{SLOT_EXTRA_ENDPOINTS}}': '* **后端开发态 API 文档**：`http://127.0.0.1:8080/docs`（仅 `APP_ENV=development` 开启）',
      '{{SLOT_FE_SRC_DIR}}': 'web/src',
      '{{SLOT_FE_STACK_SUMMARY}}': 'React + TypeScript + Vite + Tailwind + shadcn/ui (Radix UI)',
      '{{SLOT_SERVER_DIR}}': 'server',
      '{{SLOT_WORKER_DIR}}': 'worker',
    });

    const leftoverSlots = findRemainingSlots(sandboxDir);
    assert.deepEqual(leftoverSlots, [], `发现未替换的模板插槽: ${leftoverSlots.join(', ')}`);

    // 写入最小 package.json 与全开版 rules.config.mjs，外加合法基准源码
    fs.writeFileSync(
      path.join(sandboxDir, 'package.json'),
      JSON.stringify(
        {
          name: 'demo-gov-app',
          private: true,
          type: 'module',
          scripts: {
            'hooks:install': 'git config core.hooksPath .githooks',
            'check:rules': 'node scripts/check-rules.mjs && node scripts/check-browser-rules.mjs',
            check: 'npm run check:rules',
            precommit: 'npm run check',
            'test:browser': 'node tests/browser/cli.mjs',
          },
        },
        null,
        2,
      ),
      'utf8',
    );

    fs.mkdirSync(path.join(sandboxDir, 'web', 'src', 'api'), { recursive: true });
    fs.mkdirSync(path.join(sandboxDir, 'web', 'src', 'lib'), { recursive: true });
    fs.writeFileSync(
      path.join(sandboxDir, 'web', 'src', 'lib', 'logger.ts'),
      `export const logger = { info: (msg: string, ctx?: unknown) => console.info(msg, ctx) };\n`,
      'utf8',
    );
    fs.mkdirSync(path.join(sandboxDir, 'web', 'src', 'components', 'ui'), { recursive: true });
    fs.mkdirSync(path.join(sandboxDir, 'web', 'src', 'components', 'business'), { recursive: true });
    fs.mkdirSync(path.join(sandboxDir, 'web', 'src', 'pages'), { recursive: true });
    fs.mkdirSync(path.join(sandboxDir, 'server', 'common', 'utils'), { recursive: true });
    fs.mkdirSync(path.join(sandboxDir, 'worker', 'src', 'core_engine'), { recursive: true });

    // 合法代码：可信传输层调 fetch、ui 基础层引 @radix-ui、页面使用安全 isAxiosError 与带 URL 字符串
    fs.writeFileSync(
      path.join(sandboxDir, 'web', 'src', 'api', 'http.ts'),
      `export async function apiRequest(path: string) { return fetch('/api' + path); }\n`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(sandboxDir, 'web', 'src', 'components', 'ui', 'Dialog.tsx'),
      `import * as DialogPrimitive from '@radix-ui/react-dialog';\nexport const Dialog = DialogPrimitive.Root;\n`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(sandboxDir, 'web', 'src', 'pages', 'HomePage.tsx'),
      `import { isAxiosError } from 'axios';\n// 正常功能说明注释（非流水账），且字符串含 https://example.com/api 不应误判\nexport function HomePage() { return isAxiosError(null) ? 'err' : 'ok'; }\n`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(sandboxDir, 'server', 'common', 'utils', 'search-filter.ts'),
      `export function safeLike(v: string) { return '%' + v.replace(/[%_\\\\]/g, '\\\\$&') + '%'; }\n`,
      'utf8',
    );

    const checkMod = await import(pathToFileURL(path.join(sandboxDir, 'scripts', 'check-rules.mjs')).href);
    const baseConfigMod = await import(pathToFileURL(path.join(sandboxDir, 'scripts', 'rules.config.mjs')).href);
    const browserRulesMod = await import(pathToFileURL(path.join(sandboxDir, 'scripts', 'browser-rules.mjs')).href);
    const browserConfigMod = await import(pathToFileURL(path.join(sandboxDir, 'scripts', 'browser-rules.config.mjs')).href);

    const fullConfig = {
      ...baseConfigMod.default,
      rules: {
        ENV001: true,
        DOC001: true,
        DOC002: true,
        COMMENT001: true,
        LOG001: true,
        RULES001: true,
        RULES002: true,
        FE001: true,
        FE002: true,
        FE003: true,
        ARCH001: true,
        ARCH002: true,
        DATA001: true,
        SEARCH001: true,
        SEARCH002: true,
      },
      backend: {
        ...baseConfigMod.default.backend,
        protectedTables: ['orders', 'ledger_entries'],
      },
      exceptions: [],
    };

    const cleanRes = checkMod.runProjectRules({ rootDir: sandboxDir, config: fullConfig });
    assert.equal(cleanRes.ok, true, `干净基准工程应通过全部门禁，实际报错: ${JSON.stringify(cleanRes.findings)}`);

    const cleanBrowserRes = browserRulesMod.runBrowserRules({ rootDir: sandboxDir, policy: browserConfigMod.default });
    assert.equal(cleanBrowserRes.ok, true, `干净基准工程应通过浏览器门禁，实际报错: ${JSON.stringify(cleanBrowserRes.findings)}`);
    console.log('    PASS: Clean full-module project passed all static & browser gates.');

    // =========================================================================
    // [2/5] 注入各类违规并逐一断言 check-rules.mjs 精准捕获 + RULES002 自清理
    // =========================================================================
    console.log('==> [2/5] Verifying positive/negative detection of all static rules...');
    fs.writeFileSync(path.join(sandboxDir, 'web', '.env.local'), 'SECRET=1\n', 'utf8');
    fs.writeFileSync(path.join(sandboxDir, 'docs', 'design', 'bad-proto.html'), '<html></html>\n', 'utf8');
    fs.mkdirSync(path.join(sandboxDir, 'docs', 'superpowers'), { recursive: true });
    fs.writeFileSync(path.join(sandboxDir, 'docs', 'leak-test.mjs'), 'console.log(1);\n', 'utf8');
    fs.writeFileSync(
      path.join(sandboxDir, 'web', 'src', 'pages', 'BadPage.tsx'),
      [
        '// Task 1.2: 临时加上页面请求',
        "import * as Popover from '@radix-ui/react-popover';",
        "import demoHelper from '../../../design-demos/example-preview/helper';",
        "export async function load() { console.log('debug leak'); return fetch('/api/list'); }",
      ].join('\n'),
      'utf8',
    );
    fs.writeFileSync(path.join(sandboxDir, 'worker', 'pyproject.toml'), 'dependencies = ["fastapi>=0.115"]\n', 'utf8');
    fs.writeFileSync(path.join(sandboxDir, 'worker', 'src', 'bad_worker.py'), 'import psycopg\nsrv = grpc.aio.server()\n', 'utf8');
    fs.writeFileSync(path.join(sandboxDir, 'worker', 'src', 'core_engine', 'bad_core.py'), 'import aio_pika\n', 'utf8');
    fs.writeFileSync(
      path.join(sandboxDir, 'server', 'orders.service.ts'),
      [
        'export function removeOrder(db: any, orders: any, kw: string) {',
        '  db.delete(orders);',
        '  const q1 = "SELECT * FROM orders WHERE meta::text ILIKE \'%abc%\'";',
        '  const q2 = `SELECT * FROM orders WHERE title ILIKE \'%${kw}%\'`;',
        '  return [q1, q2];',
        '}',
      ].join('\n'),
      'utf8',
    );

    const dirtyRes = checkMod.runProjectRules({ rootDir: sandboxDir, config: fullConfig });
    assert.equal(dirtyRes.ok, false);
    const hitRules = new Set(dirtyRes.findings.map((f) => f.rule));
    for (const expectedRule of [
      'ENV001', 'DOC001', 'DOC002', 'COMMENT001', 'LOG001',
      'FE001', 'FE002', 'FE003',
      'ARCH001', 'ARCH002',
      'DATA001', 'SEARCH001', 'SEARCH002',
    ]) {
      assert.ok(hitRules.has(expectedRule), `应精准拦截违规规则 ${expectedRule}，实际命中: ${[...hitRules].join(',')}`);
    }

    // 清理违规文件并验证 RULES002（精确例外生效 & 存量移除后自动报 RULES002 要求删例外）
    fs.rmSync(path.join(sandboxDir, 'web', '.env.local'));
    fs.rmSync(path.join(sandboxDir, 'docs', 'design', 'bad-proto.html'));
    fs.rmSync(path.join(sandboxDir, 'docs', 'superpowers'), { recursive: true, force: true });
    fs.rmSync(path.join(sandboxDir, 'docs', 'leak-test.mjs'));
    fs.rmSync(path.join(sandboxDir, 'web', 'src', 'pages', 'BadPage.tsx'));
    fs.rmSync(path.join(sandboxDir, 'worker', 'pyproject.toml'));
    fs.rmSync(path.join(sandboxDir, 'worker', 'src', 'bad_worker.py'));
    fs.rmSync(path.join(sandboxDir, 'worker', 'src', 'core_engine', 'bad_core.py'));
    fs.rmSync(path.join(sandboxDir, 'server', 'orders.service.ts'));

    // 验证 target/ 目录被默认忽略（即使内部有 .env 或 println! 也不误报），而 src-tauri/src 下裸 println! 被 LOG001 拦截
    fs.mkdirSync(path.join(sandboxDir, 'target', 'debug'), { recursive: true });
    fs.writeFileSync(path.join(sandboxDir, 'target', 'debug', 'gen.rs'), 'fn main() { println!("ignored"); }\n', 'utf8');
    fs.writeFileSync(path.join(sandboxDir, 'target', '.env'), 'IGNORED=1\n', 'utf8');
    assert.equal(checkMod.runProjectRules({ rootDir: sandboxDir, config: fullConfig }).ok, true, 'target/ 目录应被默认忽略');

    fs.mkdirSync(path.join(sandboxDir, 'src-tauri', 'src'), { recursive: true });
    const badRsFile = path.join(sandboxDir, 'src-tauri', 'src', 'bad.rs');
    fs.writeFileSync(badRsFile, 'pub fn run() { println!("debug leak"); }\n', 'utf8');
    const rsLogRes = checkMod.runProjectRules({ rootDir: sandboxDir, config: fullConfig });
    assert.equal(rsLogRes.ok, false);
    assert.ok(rsLogRes.findings.some((f) => f.rule === 'LOG001' && f.file === 'src-tauri/src/bad.rs'), 'LOG001 应拦截 Rust 业务源码裸调 println!');
    fs.rmSync(badRsFile);
    fs.rmSync(path.join(sandboxDir, 'target'), { recursive: true, force: true });

    const legacyFile = path.join(sandboxDir, 'web', 'src', 'pages', 'LegacyHealth.tsx');
    fs.writeFileSync(legacyFile, "export const probe = () => fetch('/healthz');\n", 'utf8');
    const configWithEx = {
      ...fullConfig,
      exceptions: [
        baseConfigMod.allow('FE001', 'web/src/pages/LegacyHealth.tsx', "export const probe = () => fetch('/healthz');", '存量健康探针兼容', 1),
      ],
    };
    assert.equal(checkMod.runProjectRules({ rootDir: sandboxDir, config: configWithEx }).ok, true, '精确匹配的存量例外应放行');

    // 同一文件若偷加第 2 处 fetch，必须失败
    fs.writeFileSync(legacyFile, "export const probe = () => fetch('/healthz');\nexport const p2 = () => fetch('/h2');\n", 'utf8');
    assert.equal(checkMod.runProjectRules({ rootDir: sandboxDir, config: configWithEx }).ok, false, '超出登记次数的同类违规必须拦截');

    // 删除该存量违规但未删例外配置时，必须报 RULES002
    fs.rmSync(legacyFile);
    const staleExRes = checkMod.runProjectRules({ rootDir: sandboxDir, config: configWithEx });
    assert.equal(staleExRes.ok, false);
    assert.ok(staleExRes.findings.some((f) => f.rule === 'RULES002'), '旧违规已删除时必须触发 RULES002 强制清理例外');
    console.log('    PASS: All 12 rules + exact exception matching + RULES002 stale cleanup verified.');

    // =========================================================================
    // [3/5] 验证 BROWSER001 / BROWSER002 防脚本散落与防旧入口回流
    // =========================================================================
    console.log('==> [3/5] Verifying BROWSER001 & BROWSER002 anti-scatter gates...');
    fs.mkdirSync(path.join(sandboxDir, 'tests', 'e2e'), { recursive: true }); // 空目录回流
    fs.writeFileSync(path.join(sandboxDir, 'playwright.extra.config.ts'), 'export default {};\n', 'utf8');
    fs.writeFileSync(path.join(sandboxDir, 'scripts', 'rogue-pw.mjs'), "import { chromium } from 'playwright';\n", 'utf8');
    fs.writeFileSync(
      path.join(sandboxDir, 'tests', 'browser', 'cases', 'live', 'bad-case.spec.ts'),
      [
        "import { test } from '../../fixtures/live';",
        "test('bad', async ({ page }) => {",
        "  await page.route('/api/x', (r) => r.continue());",
        "  await page.goto('http://localhost:5173/login');",
        "  await page.screenshot({ path: 'leak.png' });",
        '});',
      ].join('\n'),
      'utf8',
    );

    const dirtyBrowserRes = browserRulesMod.runBrowserRules({ rootDir: sandboxDir, policy: browserConfigMod.default });
    assert.equal(dirtyBrowserRes.ok, false);
    const bRules = new Set(dirtyBrowserRes.findings.map((f) => f.rule));
    assert.ok(bRules.has('BROWSER001') && bRules.has('BROWSER002'));
    assert.ok(dirtyBrowserRes.findings.length >= 6, `应捕获全部 6 处浏览器违规，实际: ${dirtyBrowserRes.findings.length}`);

    fs.rmSync(path.join(sandboxDir, 'tests', 'e2e'), { recursive: true, force: true });
    fs.rmSync(path.join(sandboxDir, 'playwright.extra.config.ts'));
    fs.rmSync(path.join(sandboxDir, 'scripts', 'rogue-pw.mjs'));
    fs.rmSync(path.join(sandboxDir, 'tests', 'browser', 'cases', 'live', 'bad-case.spec.ts'));
    console.log('    PASS: BROWSER001 & BROWSER002 caught all rogue scripts, routes, ports, screenshots, and legacy dirs.');

    // =========================================================================
    // [4/5] 验证 vite-design-demos-plugin.mjs 真实 HTTP 挂载与目录穿越防护
    // =========================================================================
    console.log('==> [4/5] Verifying /demo preview plugin over real local HTTP server...');
    const demoPluginMod = await import(
      pathToFileURL(path.join(sandboxDir, 'scripts', 'vite-design-demos-plugin.mjs')).href
    );
    await runHttpTests(demoPluginMod.createDesignDemosMiddleware, path.join(sandboxDir, 'design-demos'));
    console.log('    PASS: /demo index, 302 slash normalization, HTML preview, and traversal guard verified.');

    // =========================================================================
    // [5/5] 验证 /tests/browser/ CLI、写保护门禁与真实本机浏览器连点 + 截图取证
    // =========================================================================
    console.log('==> [5/5] Verifying /tests/browser/ CLI & real browser click-through execution...');
    const cliPath = path.join(sandboxDir, 'tests', 'browser', 'cli.mjs');

    // 5.1 --list 枚举
    const listRun = spawnSync(process.execPath, [cliPath, '--list'], { cwd: sandboxDir, encoding: 'utf8' });
    assert.equal(listRun.status, 0, `--list failed: ${listRun.stderr}`);
    assert.ok(listRun.stdout.includes('app-shell-smoke') && listRun.stdout.includes('interactive-flow-mocked'));

    // 5.2 写操作安全门禁（WRITE_BLOCKED 与 REMOTE_WRITE_BLOCKED）
    const writeSpec = path.join(sandboxDir, 'tests', 'browser', 'cases', 'live', 'temp-write.spec.ts');
    fs.writeFileSync(
      writeSpec,
      [
        "import { defineBrowserCase, test } from '../../fixtures/live';",
        "export const caseMeta = defineBrowserCase({ id: 'temp-write-case', page: 'app', suite: 'live', write: true });",
        "test('temp-write-case', async ({ page }) => { await page.goto('/'); });",
      ].join('\n'),
      'utf8',
    );
    const blocked1 = spawnSync(process.execPath, [cliPath, '--case', 'temp-write-case'], {
      cwd: sandboxDir,
      encoding: 'utf8',
    });
    assert.notEqual(blocked1.status, 0);
    assert.ok(blocked1.stderr.includes('WRITE_BLOCKED'), '未传 --allow-write 必须拦截写用例');

    const blocked2 = spawnSync(
      process.execPath,
      [cliPath, '--case', 'temp-write-case', '--allow-write', '--base-url', 'https://prod.example.com'],
      { cwd: sandboxDir, encoding: 'utf8' },
    );
    assert.notEqual(blocked2.status, 0);
    assert.ok(blocked2.stderr.includes('REMOTE_WRITE_BLOCKED'), '非本地域名写操作默认必须拦截');
    fs.rmSync(writeSpec);

    // 5.3 真机 Playwright 连点实测（mocked 双端视口 + 检查点截图 + live 真实本地 HTTP 服务 + 失败自动取证）
    const pwCli = findAvailablePlaywrightCli();
    if (!pwCli) {
      console.log('    SKIP real browser launch: @playwright/test not found in sibling projects.');
    } else {
      const envWithPw = { ...process.env, PLAYWRIGHT_CLI_PATH: pwCli };

      // (a) 跑 mocked 双视口（desktop + mobile）真实表单连点 + 主动检查点截图
      const mockedRun = spawnSync(
        process.execPath,
        [
          cliPath,
          '--case', 'interactive-flow-mocked',
          '--suite', 'mocked',
          '--device', 'desktop',
          '--device', 'mobile',
          '--screenshots', 'checkpoints',
          '--headless',
        ],
        { cwd: sandboxDir, env: envWithPw, encoding: 'utf8' },
      );
      assert.equal(
        mockedRun.status,
        0,
        `mocked 真实浏览器连点执行失败:\nSTDOUT:\n${mockedRun.stdout}\nSTDERR:\n${mockedRun.stderr}`,
      );

      const lastRun1 = JSON.parse(fs.readFileSync(path.join(sandboxDir, '.tmp', 'browser', 'last-run.json'), 'utf8'));
      const evFiles1 = fs.readdirSync(path.join(lastRun1.runDir, 'evidence'));
      assert.ok(evFiles1.some((f) => f.includes('desktop') && f.includes('before-submit') && f.endsWith('.png')));
      assert.ok(evFiles1.some((f) => f.includes('mobile') && f.includes('after-submit') && f.endsWith('.png')));
      assert.ok(evFiles1.includes('evidence-summary.json'));

      // (b) 起真实本地 HTTP 服务，跑 live app-shell-smoke + 验证页面 console.error 自动失败取证
      const liveServer = http.createServer((req, res) => {
        if (req.url === '/crash') {
          res.statusCode = 200;
          res.setHeader('content-type', 'text/html; charset=utf-8');
          res.end('<!doctype html><html><body><h1>Crash</h1><script>console.error("BOOM_ERR");</script></body></html>');
          return;
        }
        res.statusCode = 200;
        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.end('<!doctype html><html><head><title>Live App</title></head><body><main>Live Ready</main></body></html>');
      });
      await new Promise((resolve) => liveServer.listen(0, '127.0.0.1', resolve));
      const livePort = liveServer.address().port;
      const liveUrl = `http://127.0.0.1:${livePort}`;

      try {
        const liveRun = await spawnAsync(
          process.execPath,
          [
            cliPath,
            '--case', 'app-shell-smoke',
            '--suite', 'live',
            '--base-url', liveUrl,
            '--screenshots', 'checkpoints',
            '--headless',
          ],
          { cwd: sandboxDir, env: envWithPw },
        );
        assert.equal(
          liveRun.status,
          0,
          `live 真实浏览器冒烟失败:\nSTDOUT:\n${liveRun.stdout}\nSTDERR:\n${liveRun.stderr}`,
        );
        const lastRun2 = JSON.parse(fs.readFileSync(path.join(sandboxDir, '.tmp', 'browser', 'last-run.json'), 'utf8'));
        const evFiles2 = fs.readdirSync(path.join(lastRun2.runDir, 'evidence'));
        assert.ok(evFiles2.some((f) => f.includes('app-shell-loaded') && f.endsWith('.png')));

        // (c) 验证页面报错时自动拦截失败并落盘 FAILURE.png + diagnostics.json
        const crashSpec = path.join(sandboxDir, 'tests', 'browser', 'cases', 'live', 'crash-probe.spec.ts');
        fs.writeFileSync(
          crashSpec,
          [
            "import { defineBrowserCase, test } from '../../fixtures/live';",
            "export const caseMeta = defineBrowserCase({ id: 'crash-probe', page: 'app', suite: 'live', write: false });",
            "test('crash-probe', async ({ page }) => { await page.goto('/crash'); });",
          ].join('\n'),
          'utf8',
        );
        const crashRun = await spawnAsync(
          process.execPath,
          [cliPath, '--case', 'crash-probe', '--suite', 'live', '--base-url', liveUrl, '--headless'],
          { cwd: sandboxDir, env: envWithPw },
        );
        assert.notEqual(crashRun.status, 0, '页面出现未预期 console.error 时必须判定测试失败');
        const lastRun3 = JSON.parse(fs.readFileSync(path.join(sandboxDir, '.tmp', 'browser', 'last-run.json'), 'utf8'));
        const evFiles3 = fs.readdirSync(path.join(lastRun3.runDir, 'evidence'));
        assert.ok(evFiles3.some((f) => f.includes('FAILURE') && f.endsWith('.png')), '失败时必须自动截取现场截图');
        assert.ok(evFiles3.some((f) => f.endsWith('diagnostics.json')), '失败时必须自动落盘 diagnostics.json');
      } finally {
        await new Promise((resolve) => liveServer.close(resolve));
      }

      console.log('    PASS: Real browser (msedge/chromium) mocked & live click-through + checkpoint PNGs + failure auto-forensics verified!');
    }

    console.log('\n==> ALL SELF-TESTS PASSED SUCCESSFULLY.');
  } finally {
    fs.rmSync(sandboxDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('\n[SELF-TEST FAILED]', err);
  process.exit(1);
});
