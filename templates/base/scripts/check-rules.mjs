#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.go', '.rs', '.java']);
const JS_TS_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);
const DOC_FORBIDDEN_DIRS = new Set(['superpowers']);
const DOC_FORBIDDEN_SCRIPT_EXTS = new Set(['.mjs', '.cjs', '.js', '.ts', '.sh', '.ps1', '.py', '.bat']);
const HTTP_CLIENT_PACKAGES = new Set(['axios', 'ky', 'node-fetch', 'cross-fetch', 'ofetch', 'superagent', 'wretch', 'undici']);
const SAFE_AXIOS_HELPERS = new Set(['isAxiosError', 'isCancel', 'AxiosError', 'CanceledError']);

const slash = (p) => p.replaceAll('\\', '/');

function normalizeSnippet(text) {
  return String(text ?? '').trim().replace(/\s+/gu, ' ');
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/**
 * 剥离 JS/TS/Go 风格注释并保留原始换行（确保报错行号精确），
 * 同时收集所有注释块供 COMMENT001 检查。
 */
function stripCStyleComments(source) {
  const comments = [];
  let stripped = '';
  let i = 0;
  let line = 1;
  const len = source.length;

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    // 字符串或模板字面量原样保留，避免把 URL "http://..." 误判为注释
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      stripped += ch;
      i += 1;
      while (i < len) {
        const c = source[i];
        stripped += c;
        if (c === '\n') line += 1;
        if (c === '\\' && i + 1 < len) {
          i += 1;
          stripped += source[i];
          if (source[i] === '\n') line += 1;
          i += 1;
          continue;
        }
        i += 1;
        if (c === quote) break;
      }
      continue;
    }

    // 单行注释 //
    if (ch === '/' && next === '/') {
      const startLine = line;
      let text = '';
      i += 2;
      while (i < len && source[i] !== '\n') {
        text += source[i];
        i += 1;
      }
      comments.push({ line: startLine, text });
      stripped += ' ';
      continue;
    }

    // 多行注释 /* ... */
    if (ch === '/' && next === '*') {
      const startLine = line;
      let text = '';
      i += 2;
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) {
        const c = source[i];
        text += c;
        if (c === '\n') {
          line += 1;
          stripped += '\n';
        }
        i += 1;
      }
      i += 2;
      comments.push({ line: startLine, text });
      stripped += ' ';
      continue;
    }

    if (ch === '\n') line += 1;
    stripped += ch;
    i += 1;
  }

  return { stripped, comments };
}

/**
 * 剥离 Python # 单行注释（避开引号字符串内部）并收集注释。
 */
function stripPythonComments(source) {
  const comments = [];
  const outLines = [];
  const lines = source.split(/\r?\n/u);

  for (let idx = 0; idx < lines.length; idx += 1) {
    const raw = lines[idx];
    let inSingle = false;
    let inDouble = false;
    let commentStart = -1;
    for (let i = 0; i < raw.length; i += 1) {
      const c = raw[i];
      if (c === '\\') {
        i += 1;
        continue;
      }
      if (!inDouble && c === "'") inSingle = !inSingle;
      else if (!inSingle && c === '"') inDouble = !inDouble;
      else if (!inSingle && !inDouble && c === '#') {
        commentStart = i;
        break;
      }
    }
    if (commentStart >= 0) {
      comments.push({ line: idx + 1, text: raw.slice(commentStart + 1) });
      outLines.push(raw.slice(0, commentStart));
    } else {
      outLines.push(raw);
    }
  }

  return { stripped: outLines.join('\n'), comments };
}

function extractCommentsAndCode(filePath, content) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.py') return stripPythonComments(content);
  return stripCStyleComments(content);
}

function walkRepo(rootDir, ignoreDirs) {
  const files = [];
  const dirs = [];
  const ignoreSet = new Set(ignoreDirs ?? []);

  function visit(currentRel) {
    const absDir = currentRel ? path.join(rootDir, currentRel) : rootDir;
    let entries;
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (ignoreSet.has(entry.name)) continue;
      const relPath = currentRel ? `${currentRel}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        dirs.push(relPath);
        visit(relPath);
      } else if (entry.isFile()) {
        files.push(relPath);
      }
    }
  }

  visit('');
  return { files, dirs };
}

function isUnderAny(relFile, prefixes) {
  for (const rawPrefix of prefixes ?? []) {
    const prefix = slash(rawPrefix).replace(/\/+$/u, '');
    if (!prefix) continue;
    if (relFile === prefix || relFile.startsWith(`${prefix}/`) || relFile.startsWith(`${prefix}.`)) {
      return true;
    }
  }
  return false;
}

function isGeneratedPath(relFile) {
  return /(?:^|\/)gen(?:\/|$)/u.test(relFile) || /\.generated\./u.test(relFile);
}

function validateExceptions(exceptions, enabledRules) {
  const errors = [];
  const seen = new Set();

  for (let i = 0; i < exceptions.length; i += 1) {
    const item = exceptions[i];
    if (!item || typeof item !== 'object') {
      errors.push({ rule: 'RULES001', file: 'scripts/rules.config.mjs', line: 1, code: '', message: `exceptions[${i}] 不是有效对象` });
      continue;
    }
    const { rule, file, code, count = 1, reason } = item;
    if (!rule || !file || !normalizeSnippet(code) || !normalizeSnippet(reason)) {
      errors.push({
        rule: 'RULES001',
        file: 'scripts/rules.config.mjs',
        line: 1,
        code: JSON.stringify(item),
        message: `exceptions[${i}] 必须同时提供非空 rule、file、code 与 reason（严禁无理由或目录级空白豁免）`,
      });
      continue;
    }
    if (!Number.isInteger(count) || count < 1) {
      errors.push({
        rule: 'RULES001',
        file: 'scripts/rules.config.mjs',
        line: 1,
        code: `${rule} @ ${file}`,
        message: `exceptions[${i}] 的 count 必须为正整数（收到: ${String(count)}）`,
      });
      continue;
    }
    const key = `${rule}::${slash(file)}::${normalizeSnippet(code)}`;
    if (seen.has(key)) {
      errors.push({
        rule: 'RULES001',
        file: 'scripts/rules.config.mjs',
        line: 1,
        code: `${rule} @ ${file}`,
        message: `exceptions 存在重复登记项（请合并到 count）：${rule} @ ${file}`,
      });
      continue;
    }
    seen.add(key);
    if (enabledRules[rule] === false) {
      errors.push({
        rule: 'RULES002',
        file: 'scripts/rules.config.mjs',
        line: 1,
        code: `${rule} @ ${file}`,
        message: `规则 ${rule} 当前未启用，请清理其挂靠的无效例外登记`,
      });
    }
  }
  return errors;
}

export function runProjectRules({ rootDir, config }) {
  const rules = config.rules ?? {};
  const { files, dirs } = walkRepo(rootDir, config.ignoreDirs);
  const rawFindings = [];

  const emit = (rule, file, line, code, message) => {
    rawFindings.push({ rule, file: slash(file), line, code: normalizeSnippet(code), message });
  };

  // -------------------------------------------------------------------------
  // ENV001: 根目录唯一 .env 门禁（禁止子目录出现 .env 或 .env.*）
  // -------------------------------------------------------------------------
  if (rules.ENV001) {
    const allowedTemplates = new Set((config.allowedEnvTemplates ?? []).map(slash));
    for (const file of files) {
      const base = path.posix.basename(file);
      const isSubdir = file.includes('/');
      if (!isSubdir) continue;
      if (base === '.env' || base.startsWith('.env.')) {
        if (allowedTemplates.has(file) || /\.example(?:\.|$)/iu.test(base)) continue;
        emit(
          'ENV001',
          file,
          1,
          file,
          '禁止在子目录放置 .env* 文件；全项目环境变量必须统一收口在仓库根目录唯一 .env（模板放 configs/.env.example）。',
        );
      }
    }
  }

  // -------------------------------------------------------------------------
  // DOC001 & DOC002: docs/ 目录边界与纯净门禁
  // -------------------------------------------------------------------------
  if (rules.DOC001 || rules.DOC002) {
    if (rules.DOC002) {
      for (const dir of dirs) {
        if (!dir.startsWith('docs/')) continue;
        const segments = dir.split('/');
        if (segments.length >= 2 && DOC_FORBIDDEN_DIRS.has(segments[1])) {
          emit(
            'DOC002',
            dir,
            1,
            dir,
            `docs/ 下禁止建立平行计划目录 "${dir}"；设计统一放 docs/design/，计划与报告统一放 docs/plans/{active,completed,reports}/。`,
          );
        }
      }
    }

    for (const file of files) {
      if (!file.startsWith('docs/')) continue;
      const ext = path.posix.extname(file).toLowerCase();
      if (rules.DOC001 && (ext === '.html' || ext === '.htm')) {
        emit(
          'DOC001',
          file,
          1,
          file,
          'docs/ 目录下严禁放置 HTML 界面/交互原型；所有视觉与交互 Demo 必须移至 design-demos/<topic>/。',
        );
      }
      if (rules.DOC002 && DOC_FORBIDDEN_SCRIPT_EXTS.has(ext)) {
        emit(
          'DOC002',
          file,
          1,
          file,
          'docs/ 目录下严禁散落可执行脚本或测试用例；工程脚本放 scripts/，浏览器实测统一收口至 tests/browser/。',
        );
      }
    }
  }

  // 预读源码文件（剥离注释，供代码规则与 COMMENT001 复用）
  const parsedCache = new Map();
  const getParsed = (relFile) => {
    if (parsedCache.has(relFile)) return parsedCache.get(relFile);
    const absPath = path.join(rootDir, relFile);
    const content = fs.readFileSync(absPath, 'utf8');
    const parsed = { content, ...extractCommentsAndCode(relFile, content) };
    parsedCache.set(relFile, parsed);
    return parsed;
  };

  // -------------------------------------------------------------------------
  // COMMENT001: 源码注释纯净纪律（禁混入 Task 1.2 / Step 3 等过程流水账）
  // -------------------------------------------------------------------------
  if (rules.COMMENT001) {
    const taskLogPattern = /\b(?:Task|Step|Subtask)\s+\d+(?:\.\d+|[a-zA-Z])?(?:\s*[:：\-—]|(?=\s+(?:已完成|完成|修复|新增|done|completed|implemented)))/u;
    for (const file of files) {
      const ext = path.posix.extname(file).toLowerCase();
      if (!CODE_EXTENSIONS.has(ext) || isGeneratedPath(file)) continue;
      if (!isUnderAny(file, config.codeDirs)) continue;
      const { comments } = getParsed(file);
      for (const c of comments) {
        if (taskLogPattern.test(c.text)) {
          emit(
            'COMMENT001',
            file,
            c.line,
            c.text,
            '源码注释严禁写入任务/步骤流水账编号（如 Task 1.2 / Step 3）；过程信息归属 Git Commit 与 docs/plans/。',
          );
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // LOG001: 全项目统一日志输出门禁（禁止业务源码绕过唯一 Logger 裸打调试输出）
  // -------------------------------------------------------------------------
  if (rules.LOG001) {
    const trustedLoggers = config.trustedLoggerPaths ?? [];
    for (const file of files) {
      const ext = path.posix.extname(file).toLowerCase();
      if (!CODE_EXTENSIONS.has(ext) || file.endsWith('.d.ts') || isGeneratedPath(file)) continue;
      if (!isUnderAny(file, config.codeDirs)) continue;
      if (isUnderAny(file, trustedLoggers)) continue;
      if (
        /\.(?:spec|test)\.[cm]?[jt]sx?$/iu.test(file) ||
        /_test\.(?:go|py|rs)$/iu.test(file) ||
        /(?:^|\/)test_[^/]+\.py$/iu.test(file)
      ) {
        continue;
      }

      const { stripped } = getParsed(file);
      const lines = stripped.split('\n');
      for (let idx = 0; idx < lines.length; idx += 1) {
        const lineText = lines[idx];
        const hitJs = JS_TS_EXTENSIONS.has(ext) && /\bconsole\.(?:log|debug|info)\s*\(/u.test(lineText);
        const hitGo = ext === '.go' && /\b(?:fmt|log)\.Print(?:ln|f)?\s*\(/u.test(lineText);
        const hitPy = ext === '.py' && /(?:^|[^.\w])print\s*\(/u.test(lineText);
        const hitRs = ext === '.rs' && /\b(?:println|eprintln|print|eprint|dbg)!\s*\(/u.test(lineText);
        if (hitJs || hitGo || hitPy || hitRs) {
          emit(
            'LOG001',
            file,
            idx + 1,
            lineText,
            '业务源码严禁绕过唯一 Logger 底座裸调调试输出（console.log / fmt.Print* / print / println! / dbg!）；请使用项目统一脱敏结构化日志封装。',
          );
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // FE001 ~ FE003: 前端唯一请求通道、无头原语收口与 design-demos 隔离
  // -------------------------------------------------------------------------
  const fe = config.frontend ?? {};
  if (rules.FE001 || rules.FE002 || rules.FE003) {
    const feSrcDir = fe.srcDir ?? 'web/src';
    for (const file of files) {
      const ext = path.posix.extname(file).toLowerCase();
      if (!JS_TS_EXTENSIONS.has(ext) || file.endsWith('.d.ts') || isGeneratedPath(file)) continue;
      if (!isUnderAny(file, [feSrcDir])) continue;
      if (/\.(?:spec|test)\.[cm]?[jt]sx?$/iu.test(file)) continue;

      const { stripped } = getParsed(file);
      const codeLines = stripped.split('\n');

      // FE003: 严禁正式前端源码 import design-demos/
      if (rules.FE003) {
        for (let idx = 0; idx < codeLines.length; idx += 1) {
          const lineText = codeLines[idx];
          if (/(?:from\s+|import\s*\(|require\s*\()\s*['"`][^'"`]*design-demos(?:\/|['"`])/u.test(lineText)) {
            emit(
              'FE003',
              file,
              idx + 1,
              lineText,
              '正式前端源码严禁直接导入 design-demos/ 下的原型文件；定稿方案须按规范抽离 Token 与正式组件。',
            );
          }
        }
      }

      // FE001: 唯一网络与流式通道（排除可信 api 底座目录）
      if (rules.FE001 && !isUnderAny(file, fe.trustedApiPaths ?? []) && isUnderAny(file, fe.businessDirs ?? [feSrcDir])) {
        for (let idx = 0; idx < codeLines.length; idx += 1) {
          const lineText = codeLines[idx];
          // 跳过 import type
          if (/^\s*import\s+type\b/u.test(lineText)) continue;

          // 检查 HTTP 库导入（放行仅导入 isAxiosError 等安全辅助函数）
          const importMatch = lineText.match(/^\s*(?:import|export)\s+(.+?)\s+from\s+['"]([^'"]+)['"]/u);
          if (importMatch) {
            const [, clause, pkg] = importMatch;
            if (HTTP_CLIENT_PACKAGES.has(pkg)) {
              const braceMatch = clause.match(/^\{([^}]+)\}$/u);
              const importedNames = braceMatch
                ? braceMatch[1]
                    .split(',')
                    .map((s) => s.trim().replace(/^type\s+/u, '').split(/\s+as\s+/u)[0].trim())
                    .filter(Boolean)
                : ['*'];
              const allSafe = importedNames.length > 0 && importedNames.every((n) => SAFE_AXIOS_HELPERS.has(n));
              if (!allSafe) {
                emit(
                  'FE001',
                  file,
                  idx + 1,
                  lineText,
                  `业务源码禁止直接引入 HTTP 客户端 "${pkg}"；请统一走 ${fe.trustedApiPaths?.[0] ?? 'api/'} 与契约生成函数。`,
                );
              }
            }
          }

          // 检查裸调 fetch / new EventSource / new XMLHttpRequest / new WebSocket
          if (/(?:^|[^.\w$])(?:window\.|globalThis\.)?(?:fetch\s*\(|new\s+(?:EventSource|XMLHttpRequest|WebSocket)\s*\()/u.test(lineText)) {
            emit(
              'FE001',
              file,
              idx + 1,
              lineText,
              `业务源码禁止裸调 fetch / EventSource / XMLHttpRequest / WebSocket；请收口至 ${fe.trustedApiPaths?.[0] ?? 'api/'}。`,
            );
          }
        }
      }

      // FE002: 无头 UI 原语封装收口
      if (rules.FE002 && isUnderAny(file, fe.uiGuardDirs ?? []) && (fe.uiPrimitives ?? []).length > 0) {
        for (let idx = 0; idx < codeLines.length; idx += 1) {
          const lineText = codeLines[idx];
          if (/^\s*import\s+type\b/u.test(lineText)) continue;
          for (const prim of fe.uiPrimitives) {
            const primRegex = new RegExp(`(?:from\\s+|import\\s*\\(|require\\s*\\()\\s*['"]${escapeRegExp(prim)}`, 'u');
            if (primRegex.test(lineText)) {
              emit(
                'FE002',
                file,
                idx + 1,
                lineText,
                `页面与业务组件禁止跨层直引底层 UI 原语 "${prim}*"；请统一在 components/ui/ 基础层封装（含标准变体与过渡动效）后复用。`,
              );
            }
          }
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // ARCH001 & ARCH002: 跨进程/分层架构依赖黑名单与核心包解耦门禁
  // -------------------------------------------------------------------------
  for (const archRuleId of ['ARCH001', 'ARCH002']) {
    if (!rules[archRuleId]) continue;
    const policies = config.architecture?.[archRuleId] ?? [];
    for (const policy of policies) {
      const forbiddenPkgs = policy.forbiddenPackages ?? [];
      if (forbiddenPkgs.length > 0) {
        const pkgAlternation = forbiddenPkgs.map(escapeRegExp).join('|');
        const depFileRegex = new RegExp(`["'](${pkgAlternation})(?:[^a-zA-Z0-9_.-]|["'])`, 'iu');
        for (const depFile of policy.dependencyFiles ?? []) {
          if (!files.includes(slash(depFile))) continue;
          const content = fs.readFileSync(path.join(rootDir, depFile), 'utf8');
          const lines = content.split(/\r?\n/u);
          for (let idx = 0; idx < lines.length; idx += 1) {
            if (/^\s*#/u.test(lines[idx])) continue;
            if (depFileRegex.test(lines[idx])) {
              emit(
                archRuleId,
                depFile,
                idx + 1,
                lines[idx],
                `[${policy.name}] 依赖清单包含禁止引入的包（违反物理边界约束）。`,
              );
            }
          }
        }
      }

      const pyImportRegex = forbiddenPkgs.length
        ? new RegExp(`^\\s*(?:import|from)\\s+(${forbiddenPkgs.map((p) => escapeRegExp(p.replaceAll('-', '_'))).join('|')})\\b`, 'u')
        : null;
      const jsImportRegex = forbiddenPkgs.length
        ? new RegExp(`(?:from\\s+|import\\s*\\(|require\\s*\\()\\s*['"](${forbiddenPkgs.map(escapeRegExp).join('|')})(?:['"/])`, 'u')
        : null;

      for (const file of files) {
        if (!isUnderAny(file, policy.targetDirs ?? [])) continue;
        const ext = path.posix.extname(file).toLowerCase();
        if (!CODE_EXTENSIONS.has(ext)) continue;
        const { stripped } = getParsed(file);
        const lines = stripped.split('\n');

        for (let idx = 0; idx < lines.length; idx += 1) {
          const lineText = lines[idx];
          if (ext === '.py' && pyImportRegex?.test(lineText)) {
            emit(archRuleId, file, idx + 1, lineText, `[${policy.name}] 存在越界导入，请保持模块解耦边界。`);
          } else if (JS_TS_EXTENSIONS.has(ext) && jsImportRegex?.test(lineText)) {
            emit(archRuleId, file, idx + 1, lineText, `[${policy.name}] 存在越界导入，请保持模块解耦边界。`);
          }

          for (const pat of policy.forbiddenCodePatterns ?? []) {
            const re = new RegExp(pat.pattern, 'u');
            if (re.test(lineText)) {
              emit(archRuleId, file, idx + 1, lineText, `[${policy.name}] ${pat.reason}`);
            }
          }
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // DATA001 & SEARCH001/002: 核心表防物理硬删与服务端安全模糊搜索
  // -------------------------------------------------------------------------
  const be = config.backend ?? {};
  if (rules.DATA001 || rules.SEARCH001 || rules.SEARCH002) {
    const protectedTables = (be.protectedTables ?? []).filter(Boolean);
    const camelVariants = protectedTables.map((t) =>
      t.replace(/_([a-z])/gu, (_, ch) => ch.toUpperCase()),
    );
    const allTableTokens = [...new Set([...protectedTables, ...camelVariants])];
    const sqlDeleteRegex = protectedTables.length
      ? new RegExp(
          `\\b(?:DELETE\\s+FROM|TRUNCATE(?:\\s+TABLE)?|DROP\\s+TABLE(?:\\s+IF\\s+EXISTS)?)\\s+["'\`]?(${protectedTables.map(escapeRegExp).join('|')})\\b`,
          'iu',
        )
      : null;
    const ormDeleteRegex = allTableTokens.length
      ? new RegExp(`\\.delete\\s*\\(\\s*(${allTableTokens.map(escapeRegExp).join('|')})\\s*\\)`, 'u')
      : null;

    for (const file of files) {
      const ext = path.posix.extname(file).toLowerCase();
      if (!CODE_EXTENSIONS.has(ext) || isGeneratedPath(file)) continue;
      if (!isUnderAny(file, be.srcDirs ?? ['server'])) continue;
      if (/\.(?:spec|test)\.[cm]?[jt]sx?$/iu.test(file) || /_test\.(?:go|py)$/iu.test(file)) continue;

      const { stripped } = getParsed(file);
      const lines = stripped.split('\n');
      const isTrustedSearchHelper = isUnderAny(file, be.trustedSearchHelperPaths ?? []);

      for (let idx = 0; idx < lines.length; idx += 1) {
        const lineText = lines[idx];

        if (rules.DATA001) {
          if (sqlDeleteRegex?.test(lineText) || ormDeleteRegex?.test(lineText)) {
            emit(
              'DATA001',
              file,
              idx + 1,
              lineText,
              '严禁对受保护核心业务表执行源码物理硬删除（DELETE / TRUNCATE / .delete()）；请走软删除、作废状态或冲红流水。',
            );
          }
        }

        if (rules.SEARCH001 && !isTrustedSearchHelper) {
          if (/::text\s+(?:i?like)\b/iu.test(lineText)) {
            emit(
              'SEARCH001',
              file,
              idx + 1,
              lineText,
              '严禁对 JSONB/复合列直接 ::text ILIKE/LIKE（会匹配 JSON 键名且破坏字段边界）；请走结构化查询或公共安全过滤辅助函数。',
            );
          }
        }

        if (rules.SEARCH002 && !isTrustedSearchHelper) {
          if (
            /['"`]%\$\{[^}]+\}%['"`]/u.test(lineText) ||
            /(?:i?like)\b[^;\n]*(?:%\$\{|['"]%['"]\s*\+)/iu.test(lineText)
          ) {
            emit(
              'SEARCH002',
              file,
              idx + 1,
              lineText,
              '严禁在服务端直接手拼未转义的 `%${keyword}%` 模糊查询；请统一调用公共 LIKE 转义函数处理 % / _ / \\。',
            );
          }
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // RULES001 & RULES002: 精确存量例外匹配与僵尸例外强制清理
  // -------------------------------------------------------------------------
  const exceptions = config.exceptions ?? [];
  const configErrors = rules.RULES001 !== false ? validateExceptions(exceptions, rules) : [];

  const buckets = new Map();
  for (const ex of exceptions) {
    if (!ex?.rule || !ex?.file || !ex?.code) continue;
    const key = `${ex.rule}::${slash(ex.file)}::${normalizeSnippet(ex.code)}`;
    buckets.set(key, { ...ex, file: slash(ex.file), matched: 0 });
  }

  const activeFindings = [...configErrors];
  for (const f of rawFindings) {
    const key = `${f.rule}::${f.file}::${f.code}`;
    const ex = buckets.get(key);
    if (ex && ex.matched < (ex.count ?? 1)) {
      ex.matched += 1;
      continue;
    }
    activeFindings.push(f);
  }

  if (rules.RULES002 !== false) {
    for (const ex of buckets.values()) {
      const expected = ex.count ?? 1;
      if (rules[ex.rule] === false) continue;
      if (ex.matched < expected) {
        activeFindings.push({
          rule: 'RULES002',
          file: 'scripts/rules.config.mjs',
          line: 1,
          code: `${ex.rule} @ ${ex.file}`,
          message: `存量例外已减少或已清除（登记 ${expected} 处，当前实际命中 ${ex.matched} 处），请同步清理或收紧 rules.config.mjs 中的陈旧例外。`,
        });
      }
    }
  }

  const enabledRuleIds = Object.entries(rules)
    .filter(([, enabled]) => Boolean(enabled))
    .map(([id]) => id);

  return {
    ok: activeFindings.length === 0,
    enabledRuleIds,
    findings: activeFindings,
  };
}

async function main() {
  const args = process.argv.slice(2);
  let rootDir = process.cwd();
  let configPath = null;

  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--root' && args[i + 1]) {
      rootDir = path.resolve(args[i + 1]);
      i += 1;
    } else if (args[i] === '--config' && args[i + 1]) {
      configPath = path.resolve(args[i + 1]);
      i += 1;
    }
  }

  const resolvedConfigPath = configPath ?? path.join(rootDir, 'scripts', 'rules.config.mjs');
  if (!fs.existsSync(resolvedConfigPath)) {
    console.error(`[FAIL][RULES000] 未找到门禁配置文件: ${resolvedConfigPath}`);
    process.exit(1);
  }

  const mod = await import(pathToFileURL(resolvedConfigPath).href);
  const config = mod.default ?? mod;
  const result = runProjectRules({ rootDir, config });

  if (!result.ok) {
    for (const f of result.findings) {
      const snippet = f.code ? `\n    > ${f.code}` : '';
      console.error(`[FAIL][${f.rule}] ${f.file}:${f.line} — ${f.message}${snippet}`);
    }
    console.error(`\n==> Project static rules FAILED (${result.findings.length} violation(s)).`);
    process.exit(1);
  }

  console.log(`==> Project static rules PASSED (${result.enabledRuleIds.join(', ')}).`);
}

const isCliEntry =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/u, '$1'));

if (isCliEntry) {
  main().catch((err) => {
    console.error('[FAIL][RULES000] 静态门禁执行异常:', err);
    process.exit(1);
  });
}
