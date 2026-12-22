#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { discoverCases, selectCases } from './runtime/selection.mjs';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(THIS_DIR, '..', '..');

/**
 * 读取仓库根目录唯一 .env（外部已存在的 process.env 永远优先）。
 */
function loadRootDotEnv(rootDir) {
  const envFile = path.join(rootDir, '.env');
  if (!fs.existsSync(envFile)) return;
  const lines = fs.readFileSync(envFile, 'utf8').split(/\r?\n/u);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

function printHelp() {
  console.log(`统一真实浏览器连点测试入口 (tests/browser/cli.mjs)

用法:
  node tests/browser/cli.mjs --list [筛选参数]
  node tests/browser/cli.mjs (--case <id> | --page <key> | --all) [运行参数]

选择范围 (必选其一，防止无参盲跑全站):
  --list                        仅列出匹配的用例元数据，不启动浏览器
  --case <id>                   精确运行单条稳定用例 ID
  --page <key>                  按页面分组筛选（可重复传参）
  --feature <key>               按功能点筛选（可重复传参）
  --suite <live|mocked>         按套件筛选（live 连真实服务 / mocked 纯前端拦截）
  --all                         显式运行当前过滤条件下的全部用例

运行与取证控制:
  --base-url <url>              目标地址（默认读根 .env 的 BROWSER_BASE_URL 或 http://127.0.0.1:\${WEB_PORT:-5173}）
  --device <desktop|mobile>     视口设备（默认 desktop，可重复传参同时跑双端）
  --role <key>                  注入的角色身份（默认 admin）
  --mode <attach|isolated>      attach 连接已有服务（默认）| isolated 自动拉起独立前端服务
  --screenshots <off|checkpoints> 检查点截图策略（默认 off）
  --checkpoint <name>           仅截取指定检查点（自动开启截图，可重复传参）
  --video <off|failures|all>    录像保留策略（默认 off）
  --channel <msedge|chrome|chromium> 浏览器通道（Windows 本地默认 msedge，CI 默认 chromium）
  --allow-write                 允许执行 write:true 的写入用例（仅限本地/隔离测试服）
  --headless                    无头模式运行浏览器
  --help, -h                    显示本帮助信息
`);
}

function parseCliArgs(argv) {
  const opts = {
    help: false,
    list: false,
    all: false,
    caseId: null,
    pages: [],
    features: [],
    suites: [],
    devices: [],
    role: 'admin',
    mode: 'attach',
    baseUrl: null,
    screenshots: 'off',
    checkpoints: [],
    video: 'off',
    channel: null,
    allowWrite: false,
    headless: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`参数 ${arg} 缺少取值`);
      i += 1;
      return argv[i];
    };

    if (arg === '--') continue;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--list') opts.list = true;
    else if (arg === '--all') opts.all = true;
    else if (arg === '--case') opts.caseId = next();
    else if (arg === '--page') opts.pages.push(next());
    else if (arg === '--feature') opts.features.push(next());
    else if (arg === '--suite') opts.suites.push(next());
    else if (arg === '--device') opts.devices.push(next());
    else if (arg === '--role') opts.role = next();
    else if (arg === '--mode') opts.mode = next();
    else if (arg === '--base-url') opts.baseUrl = next();
    else if (arg === '--screenshots') opts.screenshots = next();
    else if (arg === '--checkpoint') {
      opts.checkpoints.push(next());
      if (opts.screenshots === 'off') opts.screenshots = 'checkpoints';
    } else if (arg === '--video') opts.video = next();
    else if (arg === '--channel') opts.channel = next();
    else if (arg === '--allow-write') opts.allowWrite = true;
    else if (arg === '--headless') opts.headless = true;
    else throw new Error(`未知参数: ${arg}（使用 --help 查看支持的参数）`);
  }

  if (opts.caseId && opts.all) {
    throw new Error('--case 与 --all 不能同时使用');
  }
  if (opts.devices.length === 0) {
    opts.devices = ['desktop'];
  }
  for (const d of opts.devices) {
    if (d !== 'desktop' && d !== 'mobile') {
      throw new Error(`不支持的 --device 取值 "${d}"（仅支持 desktop 或 mobile）`);
    }
  }
  if (opts.mode !== 'attach' && opts.mode !== 'isolated') {
    throw new Error(`不支持的 --mode 取值 "${opts.mode}"（仅支持 attach 或 isolated）`);
  }

  return opts;
}

/**
 * 自动在根目录、web/、client/ 中定位 @playwright/test 的 JS CLI 入口，
 * 使用 node 直接调用，彻底避开 Windows .cmd 参数转义与多目录结构差异。
 */
function resolvePlaywrightCli(rootDir) {
  if (process.env.PLAYWRIGHT_CLI_PATH && fs.existsSync(process.env.PLAYWRIGHT_CLI_PATH)) {
    return process.env.PLAYWRIGHT_CLI_PATH;
  }
  const searchBases = [
    path.join(rootDir, 'package.json'),
    path.join(rootDir, 'web', 'package.json'),
    path.join(rootDir, 'client', 'package.json'),
  ];
  for (const pkgPath of searchBases) {
    if (!fs.existsSync(pkgPath)) continue;
    try {
      const req = createRequire(pkgPath);
      const pkgJsonResolved = req.resolve('@playwright/test/package.json');
      const cliJs = path.join(path.dirname(pkgJsonResolved), 'cli.js');
      if (fs.existsSync(cliJs)) return cliJs;
    } catch {
      // 继续尝试下一个候选目录
    }
  }
  return null;
}

function makeRunId() {
  const now = new Date();
  const stamp = now.toISOString().replace(/[-:T]/gu, '').slice(0, 14);
  const rand = crypto.randomBytes(3).toString('hex');
  return `${stamp}-${rand}`;
}

function main() {
  loadRootDotEnv(ROOT_DIR);

  let opts;
  try {
    opts = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`[FAIL][CLI_ARGS] ${err.message}`);
    process.exit(2);
  }

  const hasScope = Boolean(opts.caseId || opts.pages.length > 0 || opts.features.length > 0 || opts.all);
  if (opts.help || (!opts.list && !hasScope)) {
    printHelp();
    process.exit(0);
  }

  const { cases, errors } = discoverCases(ROOT_DIR, 'tests/browser');
  if (errors.length > 0) {
    for (const e of errors) console.error(`[FAIL][CASE_META] ${e}`);
    process.exit(1);
  }

  const defaultPort = process.env.WEB_PORT || '5173';
  const baseUrl = opts.baseUrl || process.env.BROWSER_BASE_URL || `http://127.0.0.1:${defaultPort}`;

  if (opts.list) {
    const filtered = cases.filter((c) => {
      if (opts.caseId && c.id !== opts.caseId) return false;
      if (opts.pages.length > 0 && !opts.pages.includes(c.page)) return false;
      if (opts.features.length > 0 && !opts.features.includes(c.feature)) return false;
      if (opts.suites.length > 0 && !opts.suites.includes(c.suite)) return false;
      return true;
    });

    console.log(`共发现 ${filtered.length} 条匹配用例 (总计 ${cases.length} 条):`);
    for (const c of filtered) {
      const writeTag = c.write ? 'WRITE(--allow-write)' : 'READONLY';
      console.log(
        `  - ${c.id} | suite=${c.suite} | page=${c.page} | feature=${c.feature} | ${writeTag} | devices=[${c.devices.join(',')}] | ${c.file}`,
      );
    }
    process.exit(0);
  }

  const selection = selectCases(cases, {
    caseId: opts.caseId,
    pages: opts.pages,
    features: opts.features,
    suites: opts.suites,
    devices: opts.devices,
    role: opts.role,
    allowWrite: opts.allowWrite,
    baseUrl,
    allowRemoteWrite: process.env.BROWSER_ALLOW_REMOTE_WRITE === 'true',
  });

  if (!selection.ok) {
    console.error(`[FAIL][${selection.code}] ${selection.message}`);
    process.exit(1);
  }

  const pwCli = resolvePlaywrightCli(ROOT_DIR);
  if (!pwCli) {
    console.error(
      '[FAIL][PLAYWRIGHT_MISSING] 未检测到 @playwright/test 依赖；请先在项目根目录（或 web/）执行 npm i -D @playwright/test。',
    );
    process.exit(1);
  }

  const runId = makeRunId();
  const runDir = path.join(ROOT_DIR, '.tmp', 'browser', runId);
  const evidenceDir = path.join(runDir, 'evidence');
  fs.mkdirSync(evidenceDir, { recursive: true });

  const manifest = {
    runId,
    startedAt: new Date().toISOString(),
    baseUrl,
    mode: opts.mode,
    role: opts.role,
    devices: opts.devices,
    screenshots: opts.screenshots,
    checkpoints: opts.checkpoints,
    allowWrite: opts.allowWrite,
    headless: opts.headless,
    cases: selection.selected.map((c) => ({ id: c.id, suite: c.suite, file: c.file, write: c.write })),
  };

  fs.writeFileSync(path.join(runDir, 'run-manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  fs.mkdirSync(path.join(ROOT_DIR, '.tmp', 'browser'), { recursive: true });
  fs.writeFileSync(
    path.join(ROOT_DIR, '.tmp', 'browser', 'last-run.json'),
    JSON.stringify({ runId, runDir, startedAt: manifest.startedAt }, null, 2),
    'utf8',
  );

  const uniqueFiles = [...new Set(selection.selected.map((c) => c.file))];
  const loaderUrl = pathToFileURL(path.join(THIS_DIR, 'runtime', 'esm-loader.mjs')).href;
  const pwArgs = [
    pwCli,
    'test',
    '-c',
    'tests/browser/playwright.config.ts',
    ...uniqueFiles,
    ...opts.devices.map((d) => `--project=${d}`),
  ];

  console.log(`==> [browser:${runId}] mode=${opts.mode} role=${opts.role} devices=${opts.devices.join(',')} screenshots=${opts.screenshots}`);
  console.log(`==> [browser:${runId}] artifacts & evidence -> .tmp/browser/${runId}/`);

  const pwNodeModules = path.resolve(path.dirname(pwCli), '..', '..');
  const mergedNodePath = [pwNodeModules, process.env.NODE_PATH]
    .filter(Boolean)
    .join(path.delimiter);
  const mergedNodeOptions = [process.env.NODE_OPTIONS, `--import=${loaderUrl}`]
    .filter(Boolean)
    .join(' ');

  const sanitizedParentEnv = { ...process.env };
  if (sanitizedParentEnv.FORCE_COLOR && sanitizedParentEnv.NO_COLOR) {
    delete sanitizedParentEnv.NO_COLOR;
  }

  const childEnv = {
    ...sanitizedParentEnv,
    NODE_PATH: mergedNodePath,
    NODE_OPTIONS: mergedNodeOptions,
    BROWSER_PW_ANCHOR: pwCli,
    BROWSER_RUN_ID: runId,
    BROWSER_RUN_DIR: runDir,
    BROWSER_BASE_URL: baseUrl,
    BROWSER_ROLE: opts.role,
    BROWSER_MODE: opts.mode,
    BROWSER_DEVICES: opts.devices.join(','),
    BROWSER_SCREENSHOTS: opts.screenshots,
    BROWSER_CHECKPOINTS: opts.checkpoints.join(','),
    BROWSER_VIDEO: opts.video,
    BROWSER_HEADLESS: opts.headless ? '1' : '0',
    ...(opts.channel ? { BROWSER_CHANNEL: opts.channel } : {}),
  };

  const res = spawnSync(process.execPath, pwArgs, {
    cwd: ROOT_DIR,
    env: childEnv,
    stdio: 'inherit',
  });

  if (res.status !== 0) {
    console.error(`==> [browser:${runId}] FAILED. 请查看取证目录: .tmp/browser/${runId}/evidence/`);
    process.exit(res.status ?? 1);
  }

  console.log(`==> [browser:${runId}] PASSED. 报告与检查点证据目录: .tmp/browser/${runId}/`);
}

main();
