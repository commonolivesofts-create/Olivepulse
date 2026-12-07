# Icon font (Stage 20)

The app uses **Material Symbols Rounded**, cut down to only the icons it uses
(`src/assets/fonts/material-symbols-rounded-subset.woff2`, about 245 KB instead of 5.4 MB).
The list of icons in the font is `src/assets/fonts/icons.txt`.

## Adding an icon

1. Use it in code in one of the forms `scripts/icon-names.mjs` recognises: `make('name')` in
   `components/ui/symbols.jsx`, `<Icon name="name" />`, or an `icon="name"` prop. Names come from
   https://fonts.google.com/icons (Rounded style).
2. The test `src/styles/icons.test.js` now fails and lists the new name. Rebuild the font from `client/`:

   ```
   pip install fonttools brotli
   node scripts/icon-names.mjs > src/assets/fonts/icons.txt
   python scripts/subset_icons.py src/assets/fonts/icons.txt
   ```

   The script stops if a name is not in the font (the name may have changed; search the full list).
3. Run the tests again and commit the new `.woff2` and `icons.txt`.

The full font comes from the `material-symbols` package (a dev dependency, only needed to rebuild).
