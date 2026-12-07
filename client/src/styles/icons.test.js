import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { collectIconNames } from '../../scripts/icon-names.mjs';

describe('icon font (Stage 20)', () => {
  it('has every icon the app uses', () => {
    const inFont = new Set(readFileSync('src/assets/fonts/icons.txt', 'utf8').split(/\r?\n/).filter(Boolean));
    const missing = collectIconNames().filter((name) => !inFont.has(name));
    // A new icon name? Rebuild the font: see client/scripts/subset-icons.md
    expect(missing).toEqual([]);
  });
});
