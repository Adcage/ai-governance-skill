#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runBrowserRules } from './browser-rules.mjs';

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

  const resolvedConfig = configPath ?? path.join(rootDir, 'scripts', 'browser-rules.config.mjs');
  if (!fs.existsSync(resolvedConfig)) {
    console.error(`[FAIL][BROWSER000] 未找到浏览器门禁配置文件: ${resolvedConfig}`);
    process.exit(1);
  }

  const mod = await import(pathToFileURL(resolvedConfig).href);
  const policy = mod.default ?? mod;
  const result = runBrowserRules({ rootDir, policy });

  if (!result.ok) {
    for (const f of result.findings) {
      console.error(`[FAIL][${f.rule}] ${f.file}:${f.line} — ${f.message}`);
    }
    console.error(`\n==> Browser static rules FAILED (${result.findings.length} violation(s)).`);
    process.exit(1);
  }

  console.log('==> Browser static rules PASSED (BROWSER001, BROWSER002).');
}

main().catch((err) => {
  console.error('[FAIL][BROWSER000] 浏览器静态门禁执行异常:', err);
  process.exit(1);
});
