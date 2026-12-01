# OlivePulse HRMS: setup and monthly flow (short guide)

Do the setup steps **once, in this order**, for **each entity** (OES and OSPL). Later steps depend on earlier ones.
Menu names below are exactly as they appear in the app (Attendance & HR workspace).

---

## Part A: one-time setup

| # | What | Where | Why it matters |
|---|------|-------|----------------|
| 1 | **Entities**: name, time zone, default shift | HRMS → Entities | Everything belongs to an entity. Its time zone reads the device clock. |
| 2 | **Employees**: profile, entity assignment (with joining date), HRMS access on | People → Employees | Only assigned people show in reports. The joining date decides where counting starts. |
| 3 | **Shifts**: start/end time, break, weekly offs (e.g. Sat/Sun off) | HRMS → Shifts | Without a shift, weekends count as working days and lateness can't be worked out. |
| 4 | **Shift assignments**: give people a shift (or set the entity's default shift in step 1) | HRMS → Shift assignments | Tells the system which shift applies to whom. |
| 5 | **Holidays**: public holidays of the year | HRMS → Holidays | Holidays are not counted as absence. |
| 6 | **Attendance policy**: grace minutes, full-day / half-day hours, punch method | Attendance → Attendance policies | **Most important.** Without it every punched day stays "Pending review". |
| 7 | **Biometric devices**: device code, entities served, user-ID mapping per employee | Attendance → Biometric devices | Connects device user IDs to employees. Unmapped punches are not counted. |
| 8 | **Leave setup**: leave types and policies (casual, sick…) | Leave → Leave setup | Needed to apply for leave. |
| 9 | **Annual Paid Leave**: choose entity + year → Show → Allocate | Leave → Annual Paid Leave | Gives everyone 5 paid days (part of the year for new joiners). Safe to run again. |
| 10 | **Automatic leave credits**: switch on | Leave → Leave balances → Credits | New joiners then get their leave automatically. |
| 11 | **Salary setup**: salary components (Basic, HRA…) and a salary structure | Payroll → Salary setup | Needed before any salary or deduction can be worked out. |
| 12 | **Payroll rules**: payroll month setting, penalty rules (late/early/short), statutory (PF, PT…) | Payroll → Payroll rules | Gives the deduction formulas. No rule = no deduction. |
| 13 | **Employee salaries**: give each person a salary, then approve it | Payroll → Employee salaries | Without an approved salary, deductions show 0. |
| 14 | **Permissions**: check roles (HR, payroll, employee) | Admin → Permissions | Controls who sees what. |

After steps 3–6, run **Attendance → Attendance processing** (recalculate) once for past months, so old punches get
their correct status.

---

## Part B: daily flow (automatic)

1. Employee punches on the biometric device.
2. The collector sends the punches to OlivePulse.
3. OlivePulse matches the device user ID to the employee and works out the day: Present / Half day / Absent / Late /
   Missing punch.
4. Employee sees it in **My attendance** and the **Home** dashboard.

**If the device fails:** HR adds or fixes punches.
- One day: **Attendance** → open the person's day → **Edit punches** → reason → **Save and recalculate**.
- Many days: **Attendance → Attendance import** (Excel template).

**Days to review:** "Missing punch" (only one punch) or "Check" (unusual punch). HR fixes them the same way.

---

## Part C: monthly flow (HR and payroll)

| Step | Who | Where |
|------|-----|-------|
| 1. Fix missing punches and review days | HR | Attendance / Attendance month |
| 2. Approve leave requests | Managers | Leave → Leave approvals |
| 3. Check the reports | HR | HRMS → Summary reports → Attendance summary, Daily attendance, Attendance deductions |
| 4. Approve, then **lock** the attendance month | HR | Attendance → Month approval |
| 5. Create and calculate the payroll month | Payroll | Payroll → Payroll |
| 6. Approve and lock payroll; publish payslips | Payroll | Payroll → Payroll |

Before step 6, deductions show as **Estimate**. After payroll is approved they show as **Final**.

---

## Part D: what employees see

| Page | Shows |
|------|-------|
| Home | Today's attendance, **Deductions** card, **Leave balance** card |
| My attendance | Day-by-day punches and status |
| My attendance reports | Monthly summary, daily attendance, deductions (Excel / PDF / print) |
| My leave | Entitlement, used, pending, remaining; apply for leave |
| My payroll | Payslips |

---

## Your copy database today: what is missing

| Missing | Effect now | Fix (step) |
|---------|-----------|------------|
| Attendance policy | All punched days "Pending review", Present = 0 | 6 |
| Shift assignments / default shift | Weekends counted as working days | 3, 4 |
| Leave types / Annual Paid Leave | No leave balances | 8, 9, 10 |
| Salaries, payroll setting, penalty rules | Deductions show 0, "No payroll setup" | 11, 12, 13 |
