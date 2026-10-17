# Future ideas

Improvements noticed while building, kept here so they are not forgotten. None of them is planned yet; each needs a decision (and, for new tables or columns, blueprint approval) before it is built.

| Idea | Why | Raised |
|---|---|---|
| **Daily summary email for overdue tasks** — one email per person per day listing how many tasks are overdue, instead of one email per overdue task per day (D-59, D-65). | Overdue emails are one per task per day; this may feel noisy for people with several late tasks. | 2026-10-16, after 4D (product owner) |
| **Split the web app into smaller files per page** (code splitting with lazy-loaded routes). | The build warns that the main JavaScript file is above 500 kB before compression (≈ 150 kB compressed). Fine for now; worth doing with the Stage 5 performance checks. | 2026-10-16, 4A |
| **Drag and drop on the task board.** | D-39 keeps status changes on the task page so the D-8 rules and reasons always apply; drag and drop would need the same checks and a reason dialog. | 2026-10-16, 3C |
| ~~**Freeze past daily-report compliance.**~~ ✅ Built in Stage 4E (`daily_compliance_days`, D-70 … D-74). | See risk [R-21](risk-log.md). | 2026-10-16, 4A → done 4E |
| **XLSX export** — add XLSX if users ask for it: an Excel download next to CSV with exactly the same rows, filters and access rules. | D-88: CSV only for now (D-7, D-79); CSV opens directly in Excel. | 2026-10-17, Stage 5 plan |
| **Full "as of that date" history** — versions of the requirement, status and calendar, so any past day could be rebuilt exactly as it was, even days saved as `BACKFILL`. | 4E saves each day's result instead (simpler, and enough for reports); this would only matter for days before 4E or after a long worker stop. | 2026-10-16, 4E |
