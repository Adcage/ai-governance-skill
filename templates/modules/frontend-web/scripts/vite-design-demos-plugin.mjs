import fs from 'node:fs';
import path from 'node:path';

/**
 * Vite 开发态静态原型预览插件（serve-only）。
 *
 * 将仓库根目录 `design-demos/` 挂载到开发服务的 `/demo` 路径：
 * - `/demo`、`/demo/`：自动扫描子目录并生成原型卡片索引页（按最新修改时间排序）
 * - `/demo/<topic>`：302 重定向补齐尾部斜杠 `/demo/<topic>/`，保证相对静态资源正确解析
 * - `/demo/<topic>/`：返回该主题的 `index.html`
 * - `/demo/<topic>/<asset>`：按安全后缀白名单返回静态资源，严格阻断目录穿越
 *
 * 仅在 `apply: 'serve'` 开发态生效（且设置 DISABLE_DESIGN_DEMOS=1 时自动关闭），绝不进入生产构建。
 */

const TOPIC_NAME_PATTERN = /^[a-z0-9][a-z0-9._-]*$/iu;

const STATIC_MIME_TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
  ['.ico', 'image/x-icon'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
  ['.ttf', 'font/ttf'],
]);

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function readReadmeMeta(readmePath, fallbackTitle) {
  let title = fallbackTitle;
  let summary = '';
  try {
    const lines = fs.readFileSync(readmePath, 'utf8').split(/\r?\n/u);
    let foundHeading = false;
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      if (!foundHeading && line.startsWith('#')) {
        const heading = line.replace(/^#+\s*/u, '').trim();
        if (heading) {
          title = heading;
          foundHeading = true;
          continue;
        }
      }
      if (/^(?:#|>|```|\||---)/u.test(line)) continue;
      const cleaned = line
        .replace(/^[-*+]\s+/u, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/gu, '$1')
        .replace(/`([^`]+)`/gu, '$1')
        .replace(/\*\*([^*]+)\*\*/gu, '$1')
        .trim();
      if (cleaned) {
        summary = cleaned.length > 140 ? `${cleaned.slice(0, 140)}…` : cleaned;
        break;
      }
    }
  } catch {
    // 无 README 时使用目录名回退
  }
  return { title, summary };
}

function listDemoTopics(demosDir) {
  if (!fs.existsSync(demosDir)) return [];
  const entries = fs.readdirSync(demosDir, { withFileTypes: true });
  const topics = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !TOPIC_NAME_PATTERN.test(entry.name)) continue;
    const topicDir = path.join(demosDir, entry.name);
    const indexHtml = path.join(topicDir, 'index.html');
    if (!fs.existsSync(indexHtml)) continue;
    const stat = fs.statSync(indexHtml);
    const meta = readReadmeMeta(path.join(topicDir, 'README.md'), entry.name);
    topics.push({
      slug: entry.name,
      title: meta.title,
      summary: meta.summary,
      updatedAt: stat.mtime.toISOString().slice(0, 16).replace('T', ' '),
      mtimeMs: stat.mtimeMs,
    });
  }
  return topics.sort((a, b) => b.mtimeMs - a.mtimeMs);
}

function renderIndexPage(mountPrefix, topics) {
  const cards = topics.length
    ? topics
        .map(
          (t) => `<a class="card" href="${mountPrefix}/${encodeURIComponent(t.slug)}/">
            <div class="head"><span class="title">${escapeHtml(t.title)}</span><code class="slug">${escapeHtml(t.slug)}</code></div>
            <p class="desc">${escapeHtml(t.summary || '点击打开交互原型预览')}</p>
            <div class="meta">最后更新：${escapeHtml(t.updatedAt)}</div>
          </a>`,
        )
        .join('\n')
    : '<div class="empty">当前 <code>design-demos/</code> 下暂无包含 <code>index.html</code> 的主题目录。</div>';

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Design Demos 原型索引</title>
  <style>
    body { margin: 0; padding: 36px 20px; font-family: Inter, "PingFang SC", "Microsoft YaHei", sans-serif; background: #f8fafc; color: #0f172a; }
    .wrap { max-width: 860px; margin: 0 auto; }
    h1 { margin: 0 0 6px; font-size: 22px; }
    .sub { margin: 0 0 24px; color: #64748b; font-size: 14px; }
    .grid { display: grid; gap: 14px; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); }
    .card { display: block; padding: 18px 20px; background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; text-decoration: none; color: inherit; transition: border-color .15s, box-shadow .15s; }
    .card:hover { border-color: #3b82f6; box-shadow: 0 4px 14px rgba(37, 99, 235, 0.08); }
    .head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 8px; }
    .title { font-weight: 600; font-size: 15px; }
    .slug { font-size: 12px; color: #475569; background: #f1f5f9; padding: 2px 6px; border-radius: 4px; }
    .desc { margin: 0 0 12px; font-size: 13px; color: #475569; line-height: 1.5; }
    .meta { font-size: 12px; color: #94a3b8; }
    .empty { padding: 32px; background: #fff; border: 1px dashed #cbd5e1; border-radius: 10px; color: #64748b; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>Design Demos 界面与交互原型索引</h1>
    <p class="sub">仅开发态挂载（serve-only），与正式前端源码物理隔离。</p>
    <div class="grid">${cards}</div>
  </div>
</body>
</html>`;
}

export function createDesignDemosMiddleware({ demosDir, mountPrefix = '/demo' }) {
  const prefix = mountPrefix.replace(/\/+$/u, '') || '/demo';

  return function designDemosMiddleware(req, res, next) {
    if (process.env.DISABLE_DESIGN_DEMOS === '1') return next();
    const method = req.method || 'GET';
    if (method !== 'GET' && method !== 'HEAD') return next();

    const rawUrl = (req.url || '/').split('?')[0];
    if (rawUrl !== prefix && !rawUrl.startsWith(`${prefix}/`)) return next();

    // 1. 索引页 /demo 或 /demo/
    if (rawUrl === prefix || rawUrl === `${prefix}/`) {
      const html = renderIndexPage(prefix, listDemoTopics(demosDir));
      res.statusCode = 200;
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.setHeader('cache-control', 'no-store');
      res.setHeader('x-content-type-options', 'nosniff');
      res.end(method === 'HEAD' ? undefined : html);
      return;
    }

    const subPath = decodeURIComponent(rawUrl.slice(prefix.length + 1));
    const parts = subPath.split('/');
    const topic = parts[0];

    if (!topic || !TOPIC_NAME_PATTERN.test(topic)) {
      res.statusCode = 404;
      res.setHeader('content-type', 'text/plain; charset=utf-8');
      res.end('Not Found');
      return;
    }

    // 2. /demo/<topic> 补齐尾部斜杠
    if (parts.length === 1) {
      res.statusCode = 302;
      res.setHeader('location', `${prefix}/${encodeURIComponent(topic)}/`);
      res.end();
      return;
    }

    const relAsset = parts.slice(1).join('/') || 'index.html';
    if (relAsset.includes('\0')) {
      res.statusCode = 400;
      res.end('Bad Request');
      return;
    }

    let realDemosRoot;
    try {
      realDemosRoot = fs.realpathSync(demosDir);
    } catch {
      res.statusCode = 404;
      res.end('Not Found');
      return;
    }

    const topicRoot = path.join(realDemosRoot, topic);
    const candidate = path.resolve(topicRoot, relAsset === '' ? 'index.html' : relAsset);
    let realTarget;
    try {
      const st = fs.statSync(candidate);
      const finalFile = st.isDirectory() ? path.join(candidate, 'index.html') : candidate;
      realTarget = fs.realpathSync(finalFile);
    } catch {
      res.statusCode = 404;
      res.setHeader('content-type', 'text/plain; charset=utf-8');
      res.end('Not Found');
      return;
    }

    // 严格防止符号链接或 ../ 目录穿越离开该 topic 目录
    let realTopicRoot;
    try {
      realTopicRoot = fs.realpathSync(topicRoot);
    } catch {
      res.statusCode = 404;
      res.end('Not Found');
      return;
    }
    if (realTarget !== realTopicRoot && !realTarget.startsWith(`${realTopicRoot}${path.sep}`)) {
      res.statusCode = 403;
      res.setHeader('content-type', 'text/plain; charset=utf-8');
      res.end('Forbidden');
      return;
    }

    const ext = path.extname(realTarget).toLowerCase();
    const mime = STATIC_MIME_TYPES.get(ext);
    if (!mime) {
      res.statusCode = 403;
      res.setHeader('content-type', 'text/plain; charset=utf-8');
      res.end('Unsupported asset type in design-demos preview');
      return;
    }

    const buf = fs.readFileSync(realTarget);
    res.statusCode = 200;
    res.setHeader('content-type', mime);
    res.setHeader('cache-control', 'no-store');
    res.setHeader('x-content-type-options', 'nosniff');
    res.end(method === 'HEAD' ? undefined : buf);
  };
}

export function designDemosPlugin(options = {}) {
  const demosDir = options.demosDir ?? path.resolve(process.cwd(), 'design-demos');
  const mountPrefix = options.mountPrefix ?? '/demo';

  return {
    name: 'vite-design-demos-preview',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(createDesignDemosMiddleware({ demosDir, mountPrefix }));
    },
  };
}

export default designDemosPlugin;
