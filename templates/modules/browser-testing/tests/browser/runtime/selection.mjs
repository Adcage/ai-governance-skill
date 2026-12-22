import fs from 'node:fs';
import path from 'node:path';

const slash = (p) => p.replaceAll('\\', '/');

function collectSpecFiles(casesDir) {
  const results = [];
  if (!fs.existsSync(casesDir)) return results;

  function visit(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.isFile() && /\.spec\.ts$/iu.test(entry.name)) results.push(full);
    }
  }
  visit(casesDir);
  return results.sort();
}

function extractStringField(block, key) {
  const m = block.match(new RegExp(`\\b${key}\\s*:\\s*['"\`]([^'"\`]+)['"\`]`, 'u'));
  return m ? m[1].trim() : null;
}

function extractBoolField(block, key, fallback = false) {
  const m = block.match(new RegExp(`\\b${key}\\s*:\\s*(true|false)\\b`, 'u'));
  return m ? m[1] === 'true' : fallback;
}

function extractArrayField(block, key, fallback) {
  const m = block.match(new RegExp(`\\b${key}\\s*:\\s*\\[([^\\]]*)\\]`, 'u'));
  if (!m) return fallback;
  const items = [...m[1].matchAll(/['"`]([^'"`]+)['"`]/gu)].map((x) => x[1].trim()).filter(Boolean);
  return items.length > 0 ? items : fallback;
}

// 静态解析 cases/{live,mocked} 下所有 .spec.ts 中的 defineBrowserCase({...}) 元数据，
// 无需启动 TS 编译器或浏览器即可秒级完成 --list 枚举与写操作安全门禁检查。
export function discoverCases(rootDir, browserRootRel = 'tests/browser') {
  const casesRoot = path.join(rootDir, browserRootRel, 'cases');
  const specFiles = collectSpecFiles(casesRoot);
  const cases = [];
  const errors = [];
  const seenIds = new Map();

  for (const absFile of specFiles) {
    const relFile = slash(path.relative(rootDir, absFile));
    const source = fs.readFileSync(absFile, 'utf8');
    const blockMatch = source.match(/defineBrowserCase\s*\(\s*\{([\s\S]*?)\}\s*\)/u);
    if (!blockMatch) {
      errors.push(`${relFile}: 缺少 defineBrowserCase({ id, page, feature, suite, write, ... }) 元数据声明`);
      continue;
    }
    const block = blockMatch[1];
    const inferredSuite = relFile.includes('/cases/mocked/') ? 'mocked' : 'live';
    const id = extractStringField(block, 'id');
    const page = extractStringField(block, 'page');
    const feature = extractStringField(block, 'feature') ?? 'default';
    const suite = extractStringField(block, 'suite') ?? inferredSuite;
    const description = extractStringField(block, 'description') ?? '';
    const write = extractBoolField(block, 'write', false);
    const devices = extractArrayField(block, 'devices', ['desktop', 'mobile']);
    const roles = extractArrayField(block, 'roles', ['any']);

    if (!id || !page) {
      errors.push(`${relFile}: defineBrowserCase 必须提供非空字符串 id 与 page`);
      continue;
    }
    if (suite !== 'live' && suite !== 'mocked') {
      errors.push(`${relFile}: suite 只能是 "live" 或 "mocked"（当前: ${suite}）`);
      continue;
    }
    if (seenIds.has(id)) {
      errors.push(`${relFile}: 用例 id "${id}" 与 ${seenIds.get(id)} 重复，请保持全仓唯一`);
      continue;
    }
    seenIds.set(id, relFile);

    cases.push({
      id,
      page,
      feature,
      suite,
      write,
      devices,
      roles,
      description,
      file: relFile,
    });
  }

  return { cases, errors };
}

export function isLocalTargetUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    return u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '::1';
  } catch {
    return false;
  }
}

export function selectCases(allCases, options) {
  const {
    caseId = null,
    pages = [],
    features = [],
    suites = [],
    devices = ['desktop'],
    role = 'admin',
    allowWrite = false,
    baseUrl = 'http://127.0.0.1:5173',
    allowRemoteWrite = false,
  } = options;

  let matched = allCases.filter((c) => {
    if (caseId && c.id !== caseId) return false;
    if (pages.length > 0 && !pages.includes(c.page)) return false;
    if (features.length > 0 && !features.includes(c.feature)) return false;
    if (suites.length > 0 && !suites.includes(c.suite)) return false;
    const deviceOk = devices.every((d) => c.devices.includes(d));
    if (!deviceOk) return false;
    const roleOk = c.roles.includes('any') || c.roles.includes(role);
    if (!roleOk) return false;
    return true;
  });

  if (matched.length === 0) {
    return {
      ok: false,
      code: 'NO_MATCH',
      message: '未命中任何满足筛选条件（case/page/feature/suite/device/role）的浏览器用例；请先用 --list 查看可用清单。',
      selected: [],
    };
  }

  const writeCases = matched.filter((c) => c.write);
  if (writeCases.length > 0 && !allowWrite) {
    const ids = writeCases.map((c) => c.id).join(', ');
    return {
      ok: false,
      code: 'WRITE_BLOCKED',
      message: `命中写操作用例 [${ids}]，默认只读保护已拦截；确认目标为隔离测试环境后请显式追加 --allow-write。`,
      selected: matched,
    };
  }

  if (writeCases.length > 0 && allowWrite && !isLocalTargetUrl(baseUrl) && !allowRemoteWrite) {
    return {
      ok: false,
      code: 'REMOTE_WRITE_BLOCKED',
      message: `目标地址 "${baseUrl}" 非本机回环地址，已阻止执行写操作用例（严禁对生产环境执行写测试；确属隔离远程测试服请显式设置 BROWSER_ALLOW_REMOTE_WRITE=true）。`,
      selected: matched,
    };
  }

  return {
    ok: true,
    code: 'OK',
    message: '',
    selected: matched,
  };
}
