# Future ideas

Improvements noticed while building, kept here so they are not forgotten. None of them is planned yet; each needs a decision (and, for new tables or columns, blueprint approval) before it is built.

| Idea | Why | Raised |
|---|---|---|
| **Daily summary email for overdue tasks** — one email per person per day listing how many tasks are overdue, instead of one email per overdue task per day (D-59, D-65). | Overdue emails are one per task per day; this may feel noisy for people with several late tasks. | 2026-10-16, after 4D (product owner) |
| **Split the web app into smaller files per page** (code splitting with lazy-loaded routes). | The build warns that the main JavaScript file is above 500 kB before compression (≈ 150 kB compressed). Fine for now; worth doing with the Stage 5 performance checks. | 2026-10-16, 4A |
| **Drag and drop on the task board.** | D-39 keeps status changes on the task page so the D-8 rules and reasons always apply; drag and drop would need the same checks and a reason dialog. | 2026-10-16, 3C |
| **Freeze past daily-report compliance.** | See risk [R-21](risk-log.md): past days are judged with today's rules. Decision due before the Stage 5 reports. | 2026-10-16, 4A |
