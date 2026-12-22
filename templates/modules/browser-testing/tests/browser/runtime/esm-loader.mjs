import { register } from 'node:module';
import { pathToFileURL } from 'node:url';

// 当项目为多语言异构仓库（例如根目录无 node_modules，前端依赖装在 web/node_modules 或 client/node_modules），
// 而浏览器测试统一收口在根目录 /tests/browser/ 时，Node 原生 ESM 向上查找不会进入子目录 web/node_modules。
// 本钩子在默认解析失败时回退到 cli.mjs 探测到的前端锚点目录完成解析，使同构与异构仓库均零配置开箱即用。
const anchorPath = process.env.BROWSER_PW_ANCHOR;
if (anchorPath) {
  const hookCode = `
    const anchorUrl = ${JSON.stringify(pathToFileURL(anchorPath).href)};
    export async function resolve(specifier, context, nextResolve) {
      try {
        return await nextResolve(specifier, context);
      } catch (err) {
        if (
          specifier === '@playwright/test' ||
          specifier.startsWith('@playwright/test/') ||
          specifier === 'playwright' ||
          specifier.startsWith('playwright/') ||
          specifier === 'playwright-core'
        ) {
          return nextResolve(specifier, { ...context, parentURL: anchorUrl });
        }
        throw err;
      }
    }
  `;
  register(`data:text/javascript;charset=utf-8,${encodeURIComponent(hookCode)}`);
}
