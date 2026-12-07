"""
Stage 20: cuts the Material Symbols Rounded font down to the icons the app uses (from 5.4 MB).

Needs Python with fonttools and brotli (pip install fonttools brotli). From client/:
  node scripts/icon-names.mjs > icons.txt
  python scripts/subset_icons.py icons.txt
Writes src/assets/fonts/material-symbols-rounded-subset.woff2. See scripts/subset-icons.md.
"""
import string
import sys

from fontTools import subset
from fontTools.ttLib import TTFont

SOURCE = 'node_modules/material-symbols/material-symbols-rounded.woff2'
TARGET = 'src/assets/fonts/material-symbols-rounded-subset.woff2'

wanted = {line.strip() for line in open(sys.argv[1], encoding='utf8') if line.strip()}
font = TTFont(SOURCE)
order = set(font.getGlyphOrder())
missing = sorted(n for n in wanted if n not in order)
if missing:
    sys.exit(f'Not in the font (check the names): {", ".join(missing)}')
keep = {n for n in wanted} | {f'{n}.fill' for n in wanted if f'{n}.fill' in order}

# Drop every ligature whose result is not an icon we keep; otherwise the letters would pull in all 3,000 icons.
for lookup in font['GSUB'].table.LookupList.Lookup:
    for sub in lookup.SubTable:
        real = sub.ExtSubTable if lookup.LookupType == 7 else sub
        if getattr(real, 'LookupType', None) == 4 or hasattr(real, 'ligatures'):
            for first in list(real.ligatures):
                real.ligatures[first] = [lig for lig in real.ligatures[first] if lig.LigGlyph in keep or lig.LigGlyph.endswith('.fill') and lig.LigGlyph[:-5] in keep]
                if not real.ligatures[first]:
                    del real.ligatures[first]

options = subset.Options()
options.flavor = 'woff2'
options.layout_features = ['*']
options.notdef_outline = True
options.name_IDs = ['*']
subsetter = subset.Subsetter(options)
subsetter.populate(glyphs=sorted(keep), text=string.ascii_lowercase + string.digits + '_')
subsetter.subset(font)
font.flavor = 'woff2'
font.save(TARGET)
print(f'{len(wanted)} icons -> {TARGET}')
