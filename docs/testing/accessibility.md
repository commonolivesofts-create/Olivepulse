# Accessibility review (Stage 5D-2)

Reviewed 2026-10-17, aiming at **WCAG 2.2 AA** (spec 10.2, decision D-91): keyboard use, labels, visible focus, contrast, phones.

## What was checked

| Check | How | Result |
|---|---|---|
| Automated scan | axe-core (WCAG 2.0–2.2 A/AA rules + best practices) on **43 page states**: every page in the menu, the signed-out pages, a detail page of each kind, a "not found" page and an open dialog, on the production build with its security headers | **Before:** 3 serious, 4 moderate. **After the fixes: 0.** No content blocked by the security policy, no script errors. |
| Keyboard | Real key presses: sign in, skip link, menu, page change, dialog open/close, table sorting, filters | All work (14 checks); 2 dialog problems found and fixed |
| Colour contrast | Every colour pair the design uses, measured (WCAG 1.4.3 text 4.5:1, 1.4.11 controls 3:1) | All pass. Lowest: input borders 3.22:1 (needs 3), white on the danger colour 4.58:1 (needs 4.5) |
| Phone width (390 px) | Every report, the home page, the four detail pages, profile, two-step sign-in, style guide | No sideways scrolling |
| Forms | Labels linked to fields, hints and errors linked with `aria-describedby`, `aria-invalid` on errors (shared `TextField`) | Already in place |

## Found and fixed

| # | Problem (who it affects) | Fix |
|---|---|---|
| 1 | **Trend bar names did not match what is shown** (serious, WCAG 2.5.3): the bars said "Week of 24 Aug 2026: 0" to screen readers, but show "0" and "24 Aug". People using voice control say what they see and could not "click 24 Aug". | Each bar's name is now its visible text plus a hidden "week of" prefix (`TrendBars` `labelPrefix`). |
| 2 | **Contrast of a pressed ghost button** (serious, 1.4.3): only in the style guide's frozen "pressed" example — the text stayed grey on the darker pressed background. | The pressed state now also uses dark text (`buttonStyles.js`). |
| 3 | **Sign-in pages: logo and tagline outside landmarks** (moderate): screen-reader users who jump between page regions could miss them. | They are now in `<header>` and `<footer>` (`AuthLayout`). |
| 4 | **No page heading when a record cannot be shown** (moderate, 2.4.6): a broken task, project, employee or report link showed only a red box. | "Task not found" etc. is now the page heading on all four detail pages. |
| 5 | **Filter dropdown names** (found in 5A): automated tools read "Period Today This week This month…" as the name. | The label is now linked by id, so the name is just "Period" (`FilterSelect`, test added). |
| 6 | **Focus stayed in the menu after changing page** (2.4.3): screen readers did not read the new page; Tab continued in the menu. | After a page change, focus moves to the page content (`AppShell`). Changing a filter does not move it. |
| 7 | **Dialogs started on the Close button** (2.4.3): keyboard users had to Tab past × first. | Dialogs start in their first field (`Dialog`). |
| 8 | **Focus was lost after closing a dialog** (2.4.3): it jumped to the top of the page, because the page removes the dialog. | The dialog gives focus back to the button that opened it — waiting a moment if that button is still "loading" (`Dialog`). |
| 9 | **Grids could stretch on phones** (1.4.10 reflow): a wide item (long email, board) could widen a column beyond the screen. | All 23 responsive grids use `grid-cols-1` on phones, including the four detail pages from the 5D list. |
| 10 | **The avatar button's name did not contain its visible text** (serious, WCAG 2.5.3 — found by the Stage 5G final check of every page in both themes): it shows the initials "TP" but was named "Account: Test Person 1", so "click TP" with voice control failed. | Named "TP, account menu for Test Person 1" (`AccountMenu`). The browser tests now switch on axe's `label-content-name-mismatch` rule, which axe 4.13 leaves off as "experimental", so this is checked on every page in CI. |
| 11 | **The task board could not be scrolled with the keyboard** (serious, 2.1.1 — same check, phones): on narrow screens it scrolls sideways, but keyboard users could not reach it. | The board takes the focus (amber ring), so the arrow keys scroll it (`Board`). |

## Grove redesign (Stage 16, 30 Nov 2026)

The new look was checked with the same automated scan (every main page, Admin / Manager / Employee, both themes), the
navigation and size tests, and measured contrast for every token pair (see
[design-system.md](../architecture/design-system.md#colours)). Result after the fixes: **0 serious or critical
problems**; the full browser suite (38 tests) passes.

| # | Problem (who it affects) | Fix |
|---|---|---|
| 12 | **Home facts list built wrongly** (serious, 1.3.1): the icons sat between the term/value pairs of a definition list, so screen readers could not pair "Email" with its value. Found when the browser tests were repaired in 16B. | The icon moved inside the term (`ProfileHero`, since replaced by the new Home). |
| 13 | **Day tiles and chart week links: name did not contain the visible text** (serious, 2.5.3). A day tile showed "21 S" but was named "21 Nov 2026: Missing"; a week link showed "16 Nov" over "0%" with no space, read as "16 Nov0%". | The tiles read their visible text first, then the full date (hidden text); a space keeps the label and value apart (`TodayParts`, `ComboChart`). |
| 14 | **Info text too close to the limit** (serious, 1.4.3): the first Grove info colour was 4.9:1 on its own background and fell below 4.5:1 on one page. | Darkened to `#30566F` (6.3:1). |
| 15 | **Weekday letter on the day tiles too faint** (serious, 1.4.3): 9px text at 80% opacity on the red "missing" tile. | Full colour and 10px. Rule added to the design system: never lower text colour with opacity. |
| 16 | **New parts** — module rail, sub-menu, header, tab bar, quick-look drawer, pulse strip. | Built accessible from the start: rail buttons named by module with `aria-current`, the sub-menu is the "Main" navigation, the drawer keeps and returns focus, the pulse strip says the day in words (`role="img"` with a full description). Scanned open in both themes. |

## Known limits — decided 2026-10-17

**B-1 · Loading spinners keep turning when "reduce motion" is on.** People who switch on "reduce motion" in their system still see the small spinning loading icon. WCAG asks to respect this only at level AAA (2.3.3), it is small and stops as soon as the page has loaded, and stopping it would make "loading" look like "frozen". *Recommendation: accept.* **Decision (product owner, 2026-10-17): ✅ accepted.**

**B-2 · No test with a real screen reader yet.** The checks above are automated tools and keyboard tests; they find most problems but not all. *Recommendation:* the product owner (or a colleague) tries a few pages with the free NVDA screen reader on Windows (see the 5D-2 checklist). The automated scan becomes part of the browser test suite in 5D-3, so new pages are checked on every change. **Decision (product owner, 2026-10-17): ✅ approved.** Result of the NVDA check: *to be confirmed by the product owner.*

## Tools

- `axe-core` / `@axe-core/playwright` — the automated rules (added to the repo's E2E suite in 5D-3).
- The contrast figures come from the colour tokens in `client/src/styles/index.css` (WCAG relative luminance formula).
