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

## Known limits — decided 2026-10-17

**B-1 · Loading spinners keep turning when "reduce motion" is on.** People who switch on "reduce motion" in their system still see the small spinning loading icon. WCAG asks to respect this only at level AAA (2.3.3), it is small and stops as soon as the page has loaded, and stopping it would make "loading" look like "frozen". *Recommendation: accept.* **Decision (product owner, 2026-10-17): ✅ accepted.**

**B-2 · No test with a real screen reader yet.** The checks above are automated tools and keyboard tests; they find most problems but not all. *Recommendation:* the product owner (or a colleague) tries a few pages with the free NVDA screen reader on Windows (see the 5D-2 checklist). The automated scan becomes part of the browser test suite in 5D-3, so new pages are checked on every change. **Decision (product owner, 2026-10-17): ✅ approved.** Result of the NVDA check: *to be confirmed by the product owner.*

## Tools

- `axe-core` / `@axe-core/playwright` — the automated rules (added to the repo's E2E suite in 5D-3).
- The contrast figures come from the colour tokens in `client/src/styles/index.css` (WCAG relative luminance formula).
