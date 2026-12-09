/**
 * Builds the in-game developer tutorial from docs/tutorial.md.
 *
 * The Markdown file is the source: it reads fine on Bitbucket or GitHub, and
 * this module turns it into a standalone page served at /tutorial/ next to
 * the game. The dev server renders it on every request; `npm run build`
 * writes dist/tutorial/index.html and copies docs/tutorial-images/ next to it.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { Marked, type Tokens } from 'marked';
import type { Plugin } from 'vite';

const SOURCE = 'docs/tutorial.md';
const IMAGES_DIR = 'docs/tutorial-images';

const EYEBROW = 'AGS implementation guide';
const SIDEBAR_NOTE =
  'Uses AGS only, with no game server. For ranked play, move the statistics updates to a trusted service such as AGS Extend.';
const SUBTITLE =
  'A developer tutorial for guest login, rooms, matchmaking, shared match state and rankings, without a game server.';

interface Heading {
  depth: number;
  text: string;
  id: string;
}

/** The repository's web URL, from package.json, used for "Markdown source" and links into the code. */
export function repositoryUrl(packageJson: string = readFileSync('package.json', 'utf8')): string | null {
  const repo = (JSON.parse(packageJson) as { repository?: string | { url?: string } }).repository;
  const url = typeof repo === 'string' ? repo : repo?.url;
  return url ? url.replace(/^git\+/, '').replace(/\.git$/, '') : null;
}

/** Link to a file in the repository's main branch, in the format of its host. */
function fileUrl(repo: string, path: string): string {
  const kind = repo.includes('github.com') ? 'blob' : 'src';
  return `${repo}/${kind}/main/${path}`;
}

export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z]+;|&#\d+;/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Resolves a link written relative to docs/ in the Markdown, for the page served at /tutorial/. */
export function resolveLink(href: string, repo: string | null): string {
  if (/^(https?:|mailto:|#)/.test(href)) return href;
  if (href.startsWith('tutorial-images/')) return `images/${href.slice('tutorial-images/'.length)}`;
  const [path = '', hash] = href.split('#');
  const parts: string[] = ['docs'];
  for (const part of path.split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  const target = parts.join('/');
  if (!repo) return href;
  return fileUrl(repo, target) + (hash ? `#${hash}` : '');
}

export interface RenderedTutorial {
  html: string;
  images: string[];
}

export function renderTutorial(markdown: string, repo: string | null = repositoryUrl()): RenderedTutorial {
  const headings: Heading[] = [];
  const images: string[] = [];
  let title = 'LetterOff developer tutorial';
  const used = new Set<string>();

  const marked = new Marked({ gfm: true });
  marked.use({
    renderer: {
      heading(token: Tokens.Heading) {
        const inner = this.parser.parseInline(token.tokens);
        if (token.depth === 1) {
          title = inner.replace(/<[^>]+>/g, '');
          return '';
        }
        let id = slug(inner);
        for (let n = 2; used.has(id); n++) id = `${slug(inner)}-${n}`;
        used.add(id);
        if (token.depth <= 3) headings.push({ depth: token.depth, text: inner.replace(/<[^>]+>/g, ''), id });
        return `<h${token.depth} id="${id}">${inner}<a class="anchor" href="#${id}" aria-label="Link to this section">#</a></h${token.depth}>\n`;
      },
      code(token: Tokens.Code) {
        const lang = (token.lang ?? '').split(/\s/)[0] ?? '';
        const label = { ts: 'TypeScript', sh: 'Shell', json: 'JSON', http: 'HTTP', prompt: 'Prompt' }[lang] ?? lang.toUpperCase();
        return (
          `<div class="code"><div class="code-bar"><span>${escapeHtml(label)}</span>` +
          `<button type="button" class="copy">Copy</button></div>` +
          `<pre><code>${escapeHtml(token.text)}</code></pre></div>\n`
        );
      },
      paragraph(token: Tokens.Paragraph) {
        // A paragraph holding only an image becomes a figure with its alt text as the caption.
        const only = token.tokens.length === 1 ? token.tokens[0] : null;
        if (only && only.type === 'image') {
          const img = only as Tokens.Image;
          const src = resolveLink(img.href, repo);
          if (src.startsWith('images/')) images.push(src.slice('images/'.length));
          const alt = escapeHtml(img.text);
          return (
            `<figure><a href="${src}" target="_blank" rel="noopener"><img src="${src}" alt="${alt}" loading="lazy"></a>` +
            `<figcaption>${alt}</figcaption></figure>\n`
          );
        }
        return false;
      },
      link(token: Tokens.Link) {
        const href = resolveLink(token.href, repo);
        const external = /^https?:/.test(href);
        const inner = this.parser.parseInline(token.tokens);
        return `<a href="${escapeHtml(href)}"${external ? ' target="_blank" rel="noopener"' : ''}>${inner}</a>`;
      },
    },
  });

  // Wide tables scroll sideways on small screens instead of widening the page.
  const body = marked
    .parse(markdown, { async: false })
    .replace(/<table>/g, '<div class="table"><table>')
    .replace(/<\/table>/g, '</table></div>');
  const words = markdown.split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.round(words / 200));
  return { html: page({ title, body, headings, minutes, repo }), images };
}

function page(p: { title: string; body: string; headings: Heading[]; minutes: number; repo: string | null }): string {
  const toc = p.headings
    .map((h) => `<li class="d${h.depth}"><a href="#${h.id}">${escapeHtml(h.text)}</a></li>`)
    .join('\n');
  const source = p.repo
    ? `<a href="${fileUrl(p.repo, SOURCE)}" target="_blank" rel="noopener">Markdown source</a>`
    : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(p.title)} | LetterOff developer tutorial</title>
<meta name="description" content="${escapeHtml(SUBTITLE)}">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 32 32%27%3E%3Crect width=%2732%27 height=%2732%27 rx=%278%27 fill=%27%23ffb547%27/%3E%3Ctext x=%2716%27 y=%2723%27 font-family=%27Arial%27 font-weight=%27800%27 font-size=%2720%27 text-anchor=%27middle%27 fill=%27%231a1305%27%3EL%3C/text%3E%3C/svg%3E">
<style>${STYLES}</style>
</head>
<body>
<a class="skip" href="#content">Skip to the tutorial</a>
<header class="top">
  <a class="brand" href="../"><span class="logo">L</span><span><strong>LetterOff</strong><small>Developer tutorial</small></span></a>
  <nav>
    <a href="../">Play the game</a>
    ${source}
    <button type="button" class="print" onclick="window.print()">Print / PDF</button>
  </nav>
</header>
<div class="layout">
  <aside class="toc" aria-label="On this page">
    <details open><summary>On this page</summary><ol>${toc}</ol></details>
    <p class="sidebar-note">${escapeHtml(SIDEBAR_NOTE)}</p>
  </aside>
  <main id="content">
    <article>
      <p class="eyebrow">${escapeHtml(EYEBROW)}</p>
      <h1>${escapeHtml(p.title)}</h1>
      <p class="subtitle">${escapeHtml(SUBTITLE)}</p>
      <p class="meta">${p.minutes} min read <span aria-hidden="true">·</span> REST + TypeScript examples</p>
      ${p.body}
    </article>
  </main>
</div>
<script>${SCRIPT}</script>
</body>
</html>
`;
}

const SCRIPT = `
if (window.matchMedia('(max-width: 960px)').matches) document.querySelector('.toc details').open = false;
document.querySelectorAll('.code .copy').forEach(function (button) {
  button.addEventListener('click', function () {
    var code = button.closest('.code').querySelector('code').textContent;
    navigator.clipboard.writeText(code).then(function () {
      button.textContent = 'Copied';
      setTimeout(function () { button.textContent = 'Copy'; }, 1500);
    });
  });
});
var links = Array.prototype.slice.call(document.querySelectorAll('.toc a'));
var targets = links.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); });
function mark() {
  var current = 0;
  targets.forEach(function (t, i) { if (t && t.getBoundingClientRect().top < 120) current = i; });
  links.forEach(function (a, i) { a.classList.toggle('active', i === current); });
}
document.addEventListener('scroll', mark, { passive: true });
mark();
`;

const STYLES = `
:root {
  --bg: #f6f6f3; --paper: #ffffff; --ink: #1c1f24; --ink-2: #4a505b; --ink-3: #7a808b;
  --line: #e4e4de; --accent: #ffb547; --accent-ink: #1a1305; --accent-deep: #9a5b00;
  --code-bg: #15181d; --code-ink: #e9ebef; --top: #0e1014;
  --font: Inter, "Segoe UI", system-ui, -apple-system, sans-serif;
  --mono: "JetBrains Mono", ui-monospace, "Cascadia Code", Consolas, monospace;
}
* { box-sizing: border-box; }
html { scroll-padding-top: 84px; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.7 var(--font); }
a { color: var(--accent-deep); text-underline-offset: 3px; }
.skip { position: absolute; left: -999px; }
.skip:focus { left: 12px; top: 12px; z-index: 10; background: var(--paper); padding: 8px 12px; }
.top { position: sticky; top: 0; z-index: 5; display: flex; align-items: center; justify-content: space-between;
  gap: 16px; padding: 12px 28px; background: var(--top); border-bottom: 3px solid var(--accent); }
.brand { display: flex; align-items: center; gap: 10px; color: #fff; text-decoration: none; }
.brand .logo { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 8px;
  background: var(--accent); color: var(--accent-ink); font-weight: 800; }
.brand strong { display: block; font-size: 16px; line-height: 1.1; }
.brand small { display: block; color: #a3a9b5; font-size: 12px; letter-spacing: .04em; }
.top nav { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; justify-content: flex-end; }
.top nav a { color: #eceef2; text-decoration: none; font-size: 14px; }
.top nav a:hover { color: var(--accent); }
.print { font: inherit; font-size: 14px; color: #eceef2; background: transparent; border: 1px solid #3a404b;
  border-radius: 8px; padding: 5px 12px; cursor: pointer; }
.print:hover { border-color: var(--accent); color: var(--accent); }
.layout { display: grid; grid-template-columns: 270px minmax(0, 1fr); gap: 32px; max-width: 1240px;
  margin: 0 auto; padding: 28px 28px 80px; }
.toc { position: sticky; top: 84px; align-self: start; max-height: calc(100vh - 104px); overflow: auto;
  font-size: 13.5px; line-height: 1.4; }
.toc summary { font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-3);
  cursor: pointer; margin-bottom: 10px; }
.toc ol { list-style: none; margin: 0; padding: 0; }
.toc li a { display: block; padding: 5px 10px; border-left: 2px solid transparent; color: var(--ink-2); text-decoration: none; }
.toc li.d3 a { padding-left: 24px; font-size: 13px; color: var(--ink-3); }
.toc a:hover { color: var(--ink); }
.sidebar-note { margin: 18px 0 0; padding: 12px 14px; border-left: 3px solid var(--accent); background: var(--paper);
  border-radius: 0 8px 8px 0; color: var(--ink-2); font-size: 13px; line-height: 1.5; }
.toc a.active { border-left-color: var(--accent); color: var(--ink); font-weight: 600; }
article { background: var(--paper); border: 1px solid var(--line); border-radius: 16px; padding: 40px 56px 56px; }
.eyebrow { margin: 0 0 6px; font-size: 12.5px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--accent-deep); }
h1 { margin: 0 0 12px; font-size: 40px; line-height: 1.15; letter-spacing: -.01em; }
.subtitle { margin: 0 0 10px; font-size: 19px; color: var(--ink-2); }
.meta { margin: 0 0 28px; padding-bottom: 24px; border-bottom: 1px solid var(--line); font-size: 13px; color: var(--ink-3); }
h2 { margin: 48px 0 14px; padding-top: 8px; font-size: 27px; line-height: 1.25; }
h3 { margin: 32px 0 10px; font-size: 20px; }
h2 .anchor, h3 .anchor { margin-left: 8px; color: var(--line); text-decoration: none; opacity: 0; }
h2:hover .anchor, h3:hover .anchor { opacity: 1; color: var(--ink-3); }
p, ul, ol { margin: 0 0 16px; }
p, li, td { overflow-wrap: anywhere; }
li { margin: 4px 0; }
li:has(> input[type=checkbox]) { list-style: none; margin-left: -22px; padding-left: 26px; text-indent: -26px; }
input[type=checkbox] { accent-color: var(--accent); margin-right: 8px; }
code { font: 0.88em var(--mono); background: #f1efe8; border: 1px solid #e6e2d6; border-radius: 5px; padding: 1px 5px; }
.code { margin: 0 0 20px; border-radius: 12px; overflow: hidden; background: var(--code-bg); }
.code-bar { display: flex; align-items: center; justify-content: space-between; padding: 6px 10px 6px 16px;
  border-bottom: 1px solid #262b33; font-size: 11.5px; font-weight: 600; letter-spacing: .08em; color: #8b919c; }
.copy { font: inherit; letter-spacing: 0; color: #c9ced6; background: #232830; border: 1px solid #343a44; border-radius: 6px;
  padding: 2px 10px; cursor: pointer; }
.copy:hover { color: var(--accent); border-color: var(--accent); }
pre { margin: 0; padding: 16px; overflow: auto; }
pre code { font-size: 13.5px; line-height: 1.6; color: var(--code-ink); background: none; border: 0; padding: 0; }
.table { margin: 0 0 20px; overflow-x: auto; }
table { width: 100%; border-collapse: collapse; font-size: 14.5px; line-height: 1.5; }
th, td { text-align: left; vertical-align: top; padding: 9px 12px; border-bottom: 1px solid var(--line); }
th { background: #faf9f5; font-size: 13px; color: var(--ink-2); border-bottom: 2px solid var(--line); }
figure { margin: 8px 0 28px; }
figure img { display: block; width: 100%; height: auto; border: 1px solid var(--line); border-radius: 10px; }
figcaption { margin-top: 8px; font-size: 13.5px; color: var(--ink-3); }
@media (max-width: 960px) {
  .layout { grid-template-columns: minmax(0, 1fr); padding: 16px 16px 60px; gap: 16px; }
  .toc { position: static; max-height: none; background: var(--paper); border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; }
  .toc details:not([open]) summary { margin-bottom: 0; }
  article { padding: 24px 20px 32px; border-radius: 12px; }
  h1 { font-size: 30px; }
  h2 { font-size: 23px; }
  .top { padding: 10px 16px; }
  .top nav a:not(:first-child), .print { display: none; }
  .brand small { white-space: nowrap; }
}
@media print {
  .top, .toc { display: none; }
  .layout { display: block; padding: 0; }
  article { border: 0; padding: 0; }
  .code { break-inside: avoid; }
  pre { white-space: pre-wrap; }
  .copy { display: none; }
  figure { break-inside: avoid; }
}
`;

const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};

/** Serves the tutorial at /tutorial/ in development and writes it into the build. */
export function tutorialPlugin(): Plugin {
  let base = '/';
  return {
    name: 'letteroff-tutorial',
    configResolved(config) {
      base = config.base;
    },
    configureServer(server) {
      const prefix = `${base}tutorial`;
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0] ?? '';
        if (url === prefix) {
          res.statusCode = 301;
          res.setHeader('Location', `${prefix}/`);
          res.end();
          return;
        }
        if (url === `${prefix}/` || url === `${prefix}/index.html`) {
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(renderTutorial(readFileSync(SOURCE, 'utf8')).html);
          return;
        }
        if (url.startsWith(`${prefix}/images/`)) {
          const name = decodeURIComponent(url.slice(`${prefix}/images/`.length));
          if (!/^[\w.-]+$/.test(name) || !MIME[extname(name).toLowerCase()]) return next();
          try {
            const data = readFileSync(join(IMAGES_DIR, name));
            res.setHeader('Content-Type', MIME[extname(name).toLowerCase()]!);
            res.end(data);
          } catch {
            next();
          }
          return;
        }
        next();
      });
    },
    generateBundle() {
      const { html, images } = renderTutorial(readFileSync(SOURCE, 'utf8'));
      this.emitFile({ type: 'asset', fileName: 'tutorial/index.html', source: html });
      const available = new Set(readdirSync(IMAGES_DIR));
      for (const name of new Set(images)) {
        if (!available.has(name)) this.error(`docs/tutorial.md uses ${name}, which isn't in ${IMAGES_DIR}.`);
        this.emitFile({ type: 'asset', fileName: `tutorial/images/${name}`, source: readFileSync(join(IMAGES_DIR, name)) });
      }
    },
  };
}
