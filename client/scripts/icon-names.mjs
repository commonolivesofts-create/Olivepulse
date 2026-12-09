/**
 * Stage 20: lists every Material Symbols name the app uses, so the icon font can be cut down to just those
 * (scripts/subset-icons.md explains how). Run from client/: node scripts/icon-names.mjs
 *
 * It finds names in these forms (keep new code to them, so the list stays complete):
 *   make('name')                    components/ui/symbols.jsx
 *   name="name" / name={'name'}     <Icon name="…" />
 *   icon="name"                     icon props on Button, LinkButton, Panel, KpiCard …
 *   'name' in an icon map           files listed in MAP_FILES (menu icons, workspace switch, KPI arrows …)
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = 'src';
const MAP_FILES = [
  'src/components/layout/menuIcons.js',
  'src/components/layout/WorkspaceSwitcher.jsx',
  'src/components/layout/ThemeMenu.jsx',
  'src/components/ui/KpiCard.jsx',
  'src/features/styleGuide/StyleGuidePage.jsx',
  'src/features/hrms/rosterData.js',
];
const NAME = /^[a-z][a-z0-9_]*$/;

function files(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(jsx?|mjs)$/.test(entry) && !/\.test\./.test(entry) ? [path] : [];
  });
}

/** Every icon name used in client/src (run with client/ as the working directory). */
export function collectIconNames() {
  const names = new Set();
  const patterns = [
    /make\('([a-z0-9_]+)'\)/g,
    // `name=` only on <Icon> / <Symbol> tags (form fields have name="email" too)
    /<(?:Icon|Symbol)\s[^>]*?\bname=["']([a-z0-9_]+)["']/g,
    /<(?:Icon|Symbol)\s[^>]*?\bname=\{\s*["']([a-z0-9_]+)["']\s*\}/g,
    /<(?:Icon|Symbol)\s[^>]*?\bname=\{[^}]*\?\s*["']([a-z0-9_]+)["']\s*:\s*["']([a-z0-9_]+)["']/g,
    /\bicon=["']([a-z0-9_]+)["']/g,
    /\bicon:\s*["']([a-z0-9_]+)["']/g,
  ];
  for (const file of files(SRC)) {
    const text = readFileSync(file, 'utf8');
    for (const re of patterns) for (const m of text.matchAll(re)) m.slice(1).forEach((n) => n && names.add(n));
  }
  // Icon maps: quoted names with an underscore, or one of the short single-word names those files use
  const SHORT =
    /^(add|search|menu|group|event|person|settings|fingerprint|monitoring|notifications|payments|check|close|bedtime)$/;
  for (const file of MAP_FILES) {
    for (const m of readFileSync(file, 'utf8').matchAll(/'([a-z][a-z0-9_]{2,})'/g)) {
      if (NAME.test(m[1]) && (m[1].includes('_') || SHORT.test(m[1]))) names.add(m[1]);
    }
  }
  // Used by components without a literal in the forms above
  ['progress_activity', 'expand_more', 'arrow_forward', 'north_east', 'south_east', 'light_mode', 'dark_mode'].forEach(
    (n) => names.add(n),
  );
  return [...names].sort();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  console.log(collectIconNames().join('\n'));
}
