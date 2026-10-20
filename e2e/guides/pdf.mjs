/**
 * Turns the user guides (docs/user-guide/*-guide.md) into PDFs for sharing with staff: a cover page, a table of
 * contents, each main section on a new page, pictures with their captions, and page numbers.
 * Usage (inside e2e/): npm run docs:pdf            — all guides
 *                      npm run docs:pdf -- employee — one guide
 * Output: docs/user-guide/pdf/<name>-guide.pdf
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Marked } from 'marked';
import { launchBrowser } from './lib.mjs';

const GUIDES = fileURLToPath(new URL('../../docs/user-guide/', import.meta.url));
const FONT = fileURLToPath(
  new URL('../../client/node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2', import.meta.url),
);
const only = process.argv[2];
const names = ['employee', 'manager', 'admin'].filter(
  (n) => (!only || n === only) && existsSync(`${GUIDES}${n}-guide.md`),
);

/** "4.1 Write today’s update" → "41-write-todays-update" (unique ids for the table of contents). */
function slugger() {
  const seen = new Map();
  return (text) => {
    const base = text
      .toLowerCase()
      .replace(/<[^>]+>/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return `s-${n === 1 ? base : `${base}-${n}`}`;
  };
}

function render(markdown) {
  const front = Object.fromEntries(
    (markdown.match(/^---\n([\s\S]*?)\n---\n/)?.[1] ?? '')
      .split('\n')
      .map((line) => line.split(/:\s*/, 2))
      .filter(([k, v]) => k && v),
  );
  const body = markdown.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/^# .*\n/m, ''); // the cover shows the title
  const slug = slugger();
  const toc = [];
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth }) {
        const text = this.parser.parseInline(tokens);
        const id = slug(text);
        if (depth <= 3) toc.push({ depth, id, text });
        return `<h${depth} id="${id}">${text}</h${depth}>\n`;
      },
    },
  });
  let html = marked.parse(body);
  // A picture followed by its italic caption → one figure that is never split over two pages.
  html = html.replace(
    /<p><img ([^>]*)><\/p>\s*<p><em>([\s\S]*?)<\/em><\/p>/g,
    (_, img, caption) => `<figure><img ${img}><figcaption>${caption}</figcaption></figure>`,
  );
  const tocHtml = toc
    .map((item) => `<li class="toc-${item.depth}"><a href="#${item.id}">${item.text}</a></li>`)
    .join('\n');
  return { front, html, tocHtml };
}

const page = ({ front, html, tocHtml }) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><base href="${pathToFileURL(GUIDES).href}">
<title>${front.title ?? 'OlivePulse guide'}</title>
<style>
  @font-face { font-family: Geist; src: url('${pathToFileURL(FONT).href}') format('woff2'); font-weight: 100 900; }
  @page { size: A4; margin: 18mm 16mm 20mm; }
  :root { --ink: #1C1A16; --muted: #615B50; --line: #E5DFD3; --soft: #F7EAD3; --amber: #8F5300; --fill: #F2A33A; }
  html { font-family: Geist, 'Segoe UI', Arial, sans-serif; font-size: 10.5pt; color: var(--ink); line-height: 1.5; }
  body { margin: 0; }
  .cover { height: 250mm; display: flex; flex-direction: column; justify-content: center; break-after: page; }
  .cover .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 16pt; }
  .cover .mark { width: 34px; height: 34px; border-radius: 999px; background: var(--fill); }
  .cover h1 { font-size: 32pt; line-height: 1.1; margin: 28mm 0 6mm; letter-spacing: -0.02em; }
  .cover .sub { font-size: 14pt; color: var(--muted); margin: 0; }
  .cover .role { display: inline-block; margin-top: 10mm; padding: 4px 14px; border-radius: 999px; background: var(--soft);
    color: var(--amber); font-weight: 600; }
  .cover .note { margin-top: auto; color: var(--muted); font-size: 9pt; }
  nav.toc { break-after: page; }
  nav.toc h2 { break-before: auto; }
  nav.toc ul { list-style: none; padding: 0; margin: 0; columns: 1; }
  nav.toc li { padding: 3px 0; border-bottom: 1px solid var(--line); }
  nav.toc li.toc-3 { padding-left: 16px; font-size: 9.5pt; color: var(--muted); }
  nav.toc a { color: inherit; text-decoration: none; }
  h2 { font-size: 18pt; margin: 0 0 4mm; padding-bottom: 2mm; border-bottom: 2px solid var(--fill); break-before: page; }
  h3 { font-size: 13pt; margin: 7mm 0 2mm; break-after: avoid; }
  h2 + p, h3 + p { margin-top: 0; }
  p, li { orphans: 3; widows: 3; }
  ul, ol { padding-left: 20px; }
  li { margin: 1.5mm 0; }
  strong { font-weight: 650; }
  figure { margin: 4mm 0 5mm; break-inside: avoid; }
  figure img { display: block; max-width: 100%; max-height: 165mm; margin: 0 auto; border: 1px solid var(--line); border-radius: 10px; }
  figcaption { margin-top: 2mm; font-size: 9pt; color: var(--muted); text-align: center; }
  blockquote { margin: 4mm 0; padding: 3mm 4mm; border-left: 4px solid var(--fill); background: #FBF6EC; border-radius: 0 8px 8px 0;
    break-inside: avoid; }
  blockquote p { margin: 0; }
  table { width: 100%; border-collapse: collapse; margin: 3mm 0 5mm; font-size: 9.5pt; break-inside: avoid; }
  th, td { text-align: left; vertical-align: top; padding: 2mm 3mm; border-bottom: 1px solid var(--line); }
  th { font-size: 8.5pt; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); }
  code { font-family: 'Cascadia Mono', Consolas, monospace; font-size: 9pt; }
</style></head><body>
<section class="cover">
  <div class="brand"><span class="mark"></span>OlivePulse</div>
  <h1>${front.title?.replace(/^OlivePulse\s*—\s*/, '') ?? 'User guide'}</h1>
  <p class="sub">${front.subtitle ?? ''}</p>
  <div><span class="role">For: ${front.role ?? ''}</span></div>
  <p class="note">OlivePulse by OliveSoft · ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}<br>
  The people and projects in the pictures are made up.</p>
</section>
<nav class="toc"><h2>Contents</h2><ul>${tocHtml}</ul></nav>
${html}
</body></html>`;

mkdirSync(`${GUIDES}pdf`, { recursive: true });
const browser = await launchBrowser();
try {
  for (const name of names) {
    const doc = render(readFileSync(`${GUIDES}${name}-guide.md`, 'utf8'));
    const htmlFile = fileURLToPath(new URL(`../.state/${name}-guide.html`, import.meta.url));
    mkdirSync(new URL('../.state/', import.meta.url), { recursive: true });
    writeFileSync(htmlFile, page(doc));
    const tab = await (await browser.newContext({ colorScheme: 'light' })).newPage();
    await tab.goto(pathToFileURL(htmlFile).href, { waitUntil: 'load' });
    await tab.evaluate(() => document.fonts.ready);
    const out = `${GUIDES}pdf/${name}-guide.pdf`;
    await tab.pdf({
      path: out,
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: `<div style="width:100%;font-size:8pt;color:#615B50;padding:0 16mm;display:flex;justify-content:space-between;font-family:Segoe UI,Arial,sans-serif">
        <span>OlivePulse — ${doc.front.role ?? ''} guide</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
      margin: { top: '18mm', bottom: '20mm', left: '16mm', right: '16mm' },
    });
    await tab.context().close();
    console.log(`  pdf/${name}-guide.pdf`);
  }
} finally {
  await browser.close();
}
