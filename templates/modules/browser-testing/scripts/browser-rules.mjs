import fs from 'node:fs';
import path from 'node:path';

const JS_TS_EXTS = new Set(['.js', '.cjs', '.mjs', '.jsx', '.ts', '.cts', '.mts', '.tsx']);
const IGNORE_DIRS = new Set([
  '.git', '.worktrees', 'worktrees', '.tmp', 'logs',
  'node_modules', 'dist', 'build', 'coverage', '.venv',
  'playwright-report', 'test-results',
]);

const PLAYWRIGHT_PACKAGES = new Set([
  'playwright',
  'playwright-core',
  '@playwright/test',
  'playwright-chromium',
  'playwright-firefox',
  'playwright-webkit',
]);

const slash = (p) => p.replaceAll('\\', '/');

function stripCommentsKeepLines(source) {
  let out = '';
  let i = 0;
  const len = source.length;
  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === "'" || ch === '"' || ch === '`') {
      const q = ch;
      out += ch;
      i += 1;
      while (i < len) {
        const c = source[i];
        out += c;
        if (c === '\\' && i + 1 < len) {
          i += 1;
          out += source[i];
          i += 1;
          continue;
        }
        i += 1;
        if (c === q) break;
      }
      continue;
    }
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && source[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function walkTree(rootDir) {
  const files = [];
  const dirs = [];
  function visit(rel) {
    const abs = rel ? path.join(rootDir, rel) : rootDir;
    let entries;
    try {
      entries = fs.readdirSync(abs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (IGNORE_DIRS.has(entry.name) || entry.isSymbolicLink()) continue;
      const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        dirs.push(nextRel);
        visit(nextRel);
      } else if (entry.isFile()) {
        files.push(nextRel);
      }
    }
  }
  visit('');
  return { files, dirs };
}

function isPlaywrightSpec(spec) {
  if (!spec) return false;
  if (PLAYWRIGHT_PACKAGES.has(spec)) return true;
  return spec.startsWith('@playwright/test/') || spec.startsWith('playwright/');
}

export function runBrowserRules({ rootDir, policy }) {
  const findings = [];
  const browserRoot = slash(policy.browserRoot ?? 'tests/browser').replace(/\/+$/u, '');
  const officialConfig = slash(policy.officialConfig ?? `${browserRoot}/playwright.config.ts`);
  const casesRoot = `${browserRoot}/cases/`;
  const fixturesRoot = `${browserRoot}/fixtures/`;
  const toolsRoot = `${browserRoot}/tools/`;

  const emit = (rule, file, line, message) => {
    findings.push({ rule, file: slash(file), line, message });
  };

  // 校验 driverExceptions 精确文件登记合法性（禁目录豁免、禁残留已删文件）
  const exceptionFiles = new Set();
  for (const ex of policy.driverExceptions ?? []) {
    if (!ex?.file || !String(ex.reason ?? '').trim()) {
      emit('BROWSER001', 'scripts/browser-rules.config.mjs', 1, 'driverExceptions 每一项必须同时提供精确文件路径 file 与非空 reason。');
      continue;
    }
    const rel = slash(ex.file);
    if (rel.endsWith('/')) {
      emit('BROWSER001', 'scripts/browser-rules.config.mjs', 1, `driverExceptions 不允许目录级豁免: ${rel}`);
      continue;
    }
    const abs = path.join(rootDir, rel);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      emit('BROWSER002', 'scripts/browser-rules.config.mjs', 1, `driverExceptions 中登记的文件不存在或已删除，请同步清理例外: ${rel}`);
      continue;
    }
    exceptionFiles.add(rel);
  }

  const { files, dirs } = walkTree(rootDir);
  const allPathsSet = new Set([...files, ...dirs]);

  // -------------------------------------------------------------------------
  // BROWSER002: 拦截旧目录、额外 playwright.config.* 与旧 package.json 脚本回流
  // -------------------------------------------------------------------------
  for (const legacy of policy.legacyPaths ?? []) {
    const cleanLegacy = slash(legacy).replace(/\/+$/u, '');
    if (allPathsSet.has(cleanLegacy)) {
      emit(
        'BROWSER002',
        cleanLegacy,
        1,
        `检测到已废弃的浏览器测试路径 "${cleanLegacy}" 回流（空目录同样禁止）；所有浏览器测试与工具统一归口至 ${browserRoot}/。`,
      );
    }
  }

  const configNameRegex = /^(?:legacy-)?playwright[^/]*\.config\.[cm]?[jt]s$/iu;
  for (const file of files) {
    const base = path.posix.basename(file);
    if (configNameRegex.test(base) && file !== officialConfig) {
      emit(
        'BROWSER002',
        file,
        1,
        `禁止新建额外的 Playwright 配置文件 "${file}"；全仓唯一官方配置为 ${officialConfig}。`,
      );
    }
  }

  if (files.includes('package.json')) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
      const scripts = pkg.scripts ?? {};
      for (const scriptName of Object.keys(scripts)) {
        const hitExact = (policy.legacyScriptNames ?? []).includes(scriptName);
        const hitPrefix = (policy.legacyScriptPrefixes ?? []).some((p) => scriptName.startsWith(p));
        if (hitExact || hitPrefix) {
          emit(
            'BROWSER002',
            'package.json',
            1,
            `package.json scripts 禁止使用分散/旧式浏览器入口 "${scriptName}"；统一通过 "test:browser": "node ${browserRoot}/cli.mjs" 执行。`,
          );
        }
      }
    } catch (err) {
      emit('BROWSER001', 'package.json', 1, `package.json 解析失败: ${err.message}`);
    }
  }

  // -------------------------------------------------------------------------
  // BROWSER001: 拦截散落驱动导入、越权创建浏览器、裸 route、硬编码截图与硬编码端口
  // -------------------------------------------------------------------------
  const ports = (policy.forbiddenHardcodedPorts ?? [3000, 4173, 5173, 8080]).join('|');
  const hardcodedOriginRegex = ports
    ? new RegExp(`['"\`]https?:\\/\\/(?:localhost|127\\.0\\.0\\.1):(?:${ports})(?:\\/|['"\`])`, 'iu')
    : null;

  for (const file of files) {
    const ext = path.posix.extname(file).toLowerCase();
    if (!JS_TS_EXTS.has(ext) || file.endsWith('.d.ts')) continue;
    // 跳过检测器自身与配置
    if (file === 'scripts/browser-rules.mjs' || file === 'scripts/browser-rules.config.mjs' || file === 'scripts/check-browser-rules.mjs') {
      continue;
    }

    const raw = fs.readFileSync(path.join(rootDir, file), 'utf8');
    const stripped = stripCommentsKeepLines(raw);
    const lines = stripped.split('\n');

    const inBrowserRoot = file === browserRoot || file.startsWith(`${browserRoot}/`);
    const inCases = file.startsWith(casesRoot);
    const inFixtures = file.startsWith(fixturesRoot);
    const inTools = file.startsWith(toolsRoot);
    const isException = exceptionFiles.has(file);

    for (let idx = 0; idx < lines.length; idx += 1) {
      const lineText = lines[idx];
      if (/^\s*import\s+type\b/u.test(lineText)) continue;

      // 1. 检查 Playwright 包导入 / require / 动态 import / export ... from
      const specMatches = [
        ...lineText.matchAll(/(?:from\s+|import\s*\(|require\s*\()\s*['"]([^'"]+)['"]/gu),
      ];
      for (const m of specMatches) {
        const spec = m[1];
        if (!isPlaywrightSpec(spec)) continue;

        if (!inBrowserRoot && !isException) {
          emit(
            'BROWSER001',
            file,
            idx + 1,
            `禁止在 ${browserRoot}/ 之外导入浏览器驱动 "${spec}"；请统一在 ${browserRoot}/cases/ 编写用例并经 cli.mjs 运行。`,
          );
        } else if (inTools) {
          emit(
            'BROWSER001',
            file,
            idx + 1,
            `${toolsRoot} 仅允许纯 Node 编排脚本，不得直接导入 "${spec}"；启动浏览器请经 ${browserRoot}/cli.mjs。`,
          );
        } else if (inBrowserRoot && /^\s*export\s+.*\bfrom\s+['"]/u.test(lineText) && !inFixtures) {
          emit(
            'BROWSER001',
            file,
            idx + 1,
            `禁止将 Playwright 驱动再导出成绕行入口（${spec}）；用例只能从 fixtures/{live,mocked}.ts 导入受控夹具。`,
          );
        }
      }

      // 2. 检查真实浏览器工厂调用（launch / launchPersistentContext / connectOverCDP / newContext）
      if (/\b(?:chromium|firefox|webkit|browserType)\s*\.\s*(?:launch|launchPersistentContext|connectOverCDP|connect)\s*\(/u.test(lineText)) {
        if (!inFixtures && !isException) {
          emit(
            'BROWSER001',
            file,
            idx + 1,
            `真实浏览器启动工厂仅允许在 ${fixturesRoot} 受控夹具（或精确登记例外）中调用；用例必须复用夹具提供的 page / context。`,
          );
        }
      }

      // 3. 用例目录专属纪律：禁止裸 page.route、禁止硬编码截图 path、禁止硬编码本地端口 origin
      if (inCases) {
        if (/\b(?:page|context)\s*\.\s*route\s*\(/u.test(lineText)) {
          emit(
            'BROWSER001',
            file,
            idx + 1,
            `用例内禁止直接调用 page.route / context.route；请使用 ${fixturesRoot}mocked.ts 提供的 mockApi 统一声明拦截。`,
          );
        }

        if (/\.screenshot\s*\(\s*\{[^}]*\bpath\s*:/u.test(lineText)) {
          emit(
            'BROWSER001',
            file,
            idx + 1,
            '用例截图禁止硬编码 path 落盘；请调用 evidence.screenshot("checkpoint-name") 将取证产物隔离至 .tmp/browser/<run-id>/。',
          );
        }

        if (hardcodedOriginRegex?.test(lineText)) {
          emit(
            'BROWSER001',
            file,
            idx + 1,
            '用例内禁止硬编码本地端口 origin（如 localhost:5173/8080）；请使用相对路径 page.goto("/...")，由 CLI --base-url 或根 .env 注入目标地址。',
          );
        }
      }
    }
  }

  return {
    ok: findings.length === 0,
    findings,
  };
}
