## Realistic use (target)

50 people at once, about one page every 5 seconds each (10 requests per second), through all lists and reports. Target: 97.5% of answers under 2000 ms (stricter than the spec's 95%).

| OK | As | Endpoint | p50 ms | p90 ms | p97.5 ms | p99 ms | answers/s | errors |
|---|---|---|---|---|---|---|---|---|
| ✅ | Manager ×40 | mix of all lists and reports | 331 | 918 | 1274 | 1419 | 8 | 0 |
| ✅ | Admin ×10 | mix of all lists and reports | 343 | 842 | 1070 | 1253 | 2 | 0 |

## Stress (for information)

50 requests in flight at the same time on ONE page, non-stop for 10 s — far more than real use.

| OK | As | Endpoint | p50 ms | p90 ms | p97.5 ms | p99 ms | answers/s | errors |
|---|---|---|---|---|---|---|---|---|
| ✅ | Admin | Employees list | 371 | 1198 | 1472 | 1489 | 87 | 0 |
| ❌ | Admin | Tasks list (all) | 339 | 403 | 2533 | 2562 | 112 | 0 |
| ✅ | Admin | Projects list | 216 | 229 | 245 | 690 | 219 | 0 |
| ✅ | Admin | Team monitor (today) | 1427 | 1594 | 1720 | 1843 | 33 | 0 |
| ❌ | Admin | Daily submission register (this month) | 5085 | 8178 | 8522 | 8553 | 5 | 0 |
| ❌ | Admin | Daily submission register (last month) | 6172 | 9404 | 9756 | 9999 | 4 | 12 |
| ❌ | Admin | Employee work summary (this month) | 0 | 0 | 0 | 0 | 0 | 100 |
| ❌ | Admin | Task performance (this month) | 6157 | 7440 | 7698 | 7753 | 5 | 0 |
| ❌ | Admin | Project progress | 6416 | 8316 | 8566 | 8647 | 5 | 0 |
| ❌ | Admin | Team capacity | 6616 | 7826 | 8097 | 8133 | 5 | 0 |
| ✅ | Admin | Activity (audit) | 220 | 236 | 249 | 257 | 224 | 0 |
| ❌ | Admin | Home dashboard | 0 | 0 | 0 | 0 | 0 | 100 |
| ✅ | Manager | Employees list | 285 | 305 | 344 | 401 | 171 | 0 |
| ✅ | Manager | Tasks list (all) | 502 | 551 | 714 | 748 | 96 | 0 |
| ✅ | Manager | Projects list | 268 | 303 | 888 | 950 | 170 | 0 |
| ✅ | Manager | Team monitor (today) | 406 | 431 | 512 | 555 | 120 | 0 |
| ✅ | Manager | Daily submission register (this month) | 607 | 676 | 838 | 914 | 79 | 0 |
| ✅ | Manager | Daily submission register (last month) | 765 | 839 | 954 | 1052 | 63 | 0 |
| ❌ | Manager | Employee work summary (this month) | 1532 | 2148 | 2436 | 2520 | 27 | 0 |
| ❌ | Manager | Task performance (this month) | 1542 | 2042 | 2153 | 2230 | 30 | 0 |
| ❌ | Manager | Project progress | 1953 | 2269 | 2458 | 2593 | 23 | 0 |
| ✅ | Manager | Team capacity | 1508 | 1629 | 1683 | 1707 | 30 | 0 |
| ❌ | Manager | Home dashboard | 3543 | 4341 | 4367 | 4375 | 10 | 0 |
