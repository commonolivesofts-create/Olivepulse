# Stage 17 — Navy & Gold refresh (plan)

> **Cancelled 30 Nov 2026** — replaced completely by [Stage 18](stage-18-plan.md) (slate, emerald & indigo). Kept for history only.

Requested 30 Nov 2026 after Grove (Stage 16). Samples: https://claude.ai/artifact/HgXfsdcQau7fRdQDMccM1L
(demonstration data only). Chosen colours: **C · Navy & Gold**. Routes, permissions, APIs and the database do not
change unless a step below says so (and then only after approval).

## Decisions (defaults used where not answered — change any of them)

1. **Colours:** Navy & Gold, light and dark (chosen).
2. **Menu hidden:** the module rail and sub-menu are removed from the page; a ☰ button in the header opens one
   slide-in menu (all modules and their pages) over the page; a click outside or Escape closes it.
3. **App chooser after sign-in:** only for people who have both apps (Tasks and HRMS). Everyone else goes straight in.
   A "switch app" button in the header returns to it. Tick box "Open my last choice next time" (per browser) — kept.
4. **Compact:** smaller page padding, gaps and controls across the app (28–30px controls, 46px header).
5. **Dashboard:** the sample's layout. Every part uses real data only; a part that needs new server work is marked
   below and built only after approval.

## Steps (stop and test after each)

| Step | What | Server change? |
|---|---|---|
| **17A Colours** | Navy & Gold tokens for both themes; contrast measured; style guide and docs | No |
| **17B Hidden menu + app chooser** | Remove rail/sub-menu, ☰ slide-in menu, compact navy header with app badge and switch button; chooser page after sign-in | No |
| **17C Compact** | Page padding, gaps, control heights, panel headers, tables tightened app-wide | No |
| **17D New dashboard** | Brief banner with presence ring, 5 KPI cards with trend lines, presence chart, Needs you, recent activity — from existing APIs | No |
| **17E Dashboard extras** | Department heat map, headcount by department, "Who's off this week" — need small read-only endpoints | **Yes — needs approval** |

16G (AI layer) stays approved in principle and not started.
