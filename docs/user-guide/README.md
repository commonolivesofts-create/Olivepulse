# OlivePulse user guides

Guides for everyday users, one per role. Share the PDFs with staff; the Markdown files are the source.

| Guide | Markdown | PDF | Pictures |
|---|---|---|---|
| Employee | [employee-guide.md](employee-guide.md) | `pdf/employee-guide.pdf` | `images/employee/` |
| Manager | [manager-guide.md](manager-guide.md) | `pdf/manager-guide.pdf` | `images/manager/` |
| Admin | [admin-guide.md](admin-guide.md) | `pdf/admin-guide.pdf` | `images/admin/` |

## Refreshing the guides after the screens change

The pictures come from the real app, filled with a made-up company (Amina Rahman, Bilal Qureshi, Zara Khan … — all
`@example.com`). The script uses **only the test database `olivepulse_test`** and its own servers on ports 4100 and
5199, like the browser tests; `olivepulse_dev` and your dev servers are never touched. MySQL must be running in XAMPP.

```
cd e2e
npm run docs:screenshots             # all guides (about 3 minutes per guide)
npm run docs:screenshots -- employee # one guide
npm run docs:pdf                     # rebuild the PDFs from the Markdown and the pictures
```

- `e2e/guides/demo-company.js` — the made-up people, the work calendar and two weeks of daily updates.
- `e2e/guides/demo-work.mjs` — projects, tasks and comments, made through the app itself.
- `e2e/guides/screenshots.mjs` — what each picture shows and what is marked (orange boxes with numbers).
- `e2e/guides/pdf.mjs` — the PDF layout: cover, contents, page numbers.
- `e2e/guides/probe.mjs` — a helper for writers: lists the exact headings, buttons and labels of each page.

If a button or label is renamed in the app, update the guide text **and** the matching line in `screenshots.mjs`
(the script finds buttons by their names, so it stops with a clear error when one is missing).

**Privacy:** no real names, emails, passwords, two-step codes or recovery codes may appear in a picture. The
invitation email picture hides the personal link.
