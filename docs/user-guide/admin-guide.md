---
title: OlivePulse — Admin guide
subtitle: Setting up OlivePulse, looking after people and keeping it safe
role: Admin
---

# OlivePulse — Admin guide

## 1. Welcome

OlivePulse is the place where your company keeps track of its work: daily updates, tasks and projects. As an **Admin** you look after OlivePulse itself:

- you **set it up**: the work calendar, the rules for daily updates, reminders and email,
- you **add people**, give them a role and a manager, and deactivate them when they leave,
- you decide **what each role may do** (permissions),
- you record **leave** and **correct reports** when something went wrong,
- you see **everyone’s** work and reports, and the **activity** of the whole company,
- you keep OlivePulse **safe**: sessions, two-step sign-in and the audit log.

Admins see everything. Please use this power carefully: most changes are recorded in the audit log, with your name.

> The people and projects in the pictures (for example **Amina Rahman**, the Admin, and her company) are made up. Your screens show your own company’s names.

## 2. Getting started

### 2.1 Activate your account

The first Admin account is created on the server by your IT team. Other Admins are invited by an Admin, like everyone else. You then receive an invitation email from OlivePulse.

1. Open the email called **Activate your account**.
2. Click **Choose your password**.

![The invitation email, with the “Choose your password” button marked](images/admin/invitation-email.png)
*The invitation email. The button opens a page where you choose your password.*

3. Type a password in **New password**.
4. Type the same password again in **Confirm password**.
5. Click **Activate account**.

![The activation page with the two password fields and the Activate account button marked](images/admin/activate-account.png)
*Choose your password (1), type it again (2), then activate your account (3).*

**Choosing a good password:** as an Admin, use a long password (at least 12 characters, better 16 or more) that you use nowhere else, ideally from a password manager. Turn on two-step sign-in too (section 10).

![The message “Your password is set” after activating the account](images/admin/account-activated.png)
*Your account is ready. You can now sign in.*

### 2.2 Sign in

1. Open OlivePulse in your web browser.
2. Type your work email address in **Email**.
3. Type your password in **Password**.
4. Click **Sign in**. If two-step sign-in is on, OlivePulse now asks for your code (section 10.3).

![The sign-in page with Email, Password, Sign in and “Forgot your password?” marked](images/admin/sign-in.png)
*Email (1), password (2), **Sign in** (3), and **Forgot your password?** (4).*

### 2.3 If you forgot your password

1. On the sign-in page, click **Forgot your password?**
2. Type your work email address in **Email**.
3. Click **Send reset link**, then open the email and follow its link.

![The forgotten-password page with the email field and the Send reset link button marked](images/admin/forgot-password.png)
*Type your email address (1) and click **Send reset link** (2).*

> Resetting your password does **not** switch off two-step sign-in. You still need your code afterwards.

## 3. Finding your way

### 3.1 The home page

Your home page shows your own day, the whole company at a glance and the **System health** box (is the background worker running, are emails going out). Every number is a link to the list behind it.

![The top of Amina Rahman’s home page](images/admin/home.png)
*The top of your home page.*

![The whole home page of an Admin](images/admin/home-dashboard.png)
*The whole home page.*

### 3.2 Moving around: the rail, the menu and the header

![The screen with seven numbered parts](images/admin/top-bar.png)
*(1) logo, (2) modules, (3) the module's pages, (4) search, (5) theme switch, (6) notifications, (7) your account.*

1. **The logo** (the green square at the top left) — back to your home page.
2. **The modules** — the dark strip on the left: **Home**, **Work**, **People**, **Time**, **Leave and requests**, **Payroll**, **Reports** and **Admin**. Point at a button to see its name. The module you are in has a green mark.
3. **The module's pages** — the list next to it shows only the pages of that module, in small groups. The page you are on is highlighted.
4. **Search** — finds any page by its name.
5. **The theme switch** — light or dark look.
6. **The bell** — your notifications.
7. **Your initials** — your account menu.

If you work in both apps, the **Tasks | HRMS** switch is at the bottom of the page list. It changes which modules you see.

The **Admin** module holds all the settings pages:

![The Admin module with all its pages](images/admin/admin-menu.png)
*The **Admin** module.*

| Page | What it is for |
|---|---|
| **Settings** | The rules for daily updates (section 4.2). |
| **Work calendar** | Time zone, working days and holidays (4.1). |
| **Finished days** | Saved results of past days; recalculating (5.6). |
| **Reminders** | Which notifications and emails are sent (4.3). |
| **Email** | The mail server, a test email and the email log (4.4). |
| **Permissions** | What each role may do (4.6). |
| **Audit log** | Everything important that happened (7). |
| **All sessions** | Everyone who is signed in (8). |
| **System status** | Is everything connected and running (9). |
| **Style guide** | The look of OlivePulse, for the people who build it. You don’t need it for daily work. |

![The Work module opened](images/admin/work-menu.png)
*The **Work** module: **Tasks**, **Daily updates** and **Projects**.*

### 3.3 Search for a page (Ctrl K)

Press **Ctrl** and **K** (on a Mac **⌘** and **K**), or click **Search**. Type a few letters, for example *email*, choose with **↓** / **↑** and press **Enter**. **Esc** closes it.

![The search window with the matching pages](images/admin/search.png)
*Search finds the settings pages quickly.*

### 3.4 Light or dark look, your account menu, phones

- The moon / sun button switches between the light and the dark look. OlivePulse remembers your choice on this computer.
- Your initials open your account menu: **Profile**, **Password**, **Two-step sign-in**, **Email choices**, **Sessions** and **Sign out**.
- On a phone, the modules move to a bar at the bottom of the screen. **More** (or the menu button, three lines, at the top right) opens every module with its pages.

![The dark look](images/admin/dark-theme.png)
*The dark look.*

![The account menu](images/admin/account-menu.png)
*Your account menu, with **Two-step sign-in** (Admins only).*

![The home page on a phone with the menu button marked](images/admin/phone-home.png)
*On a phone, tap the menu button…*

![The phone menu](images/admin/phone-menu.png)
*…and the menu fills the screen.*

## 4. First-time setup, in this order

Do these steps once, before you invite your colleagues. The order matters: the calendar and the rules decide how daily updates are judged from the first day.

### 4.1 The work calendar

1. Open **Admin** → **Work calendar**.
2. Choose the **Company time zone**. Deadlines and “today” follow this time zone.
3. Choose **Reports are expected from**: the first day on which daily updates count. Days before it never count as missing.
4. Tick the **Working days**, for example Monday to Friday.
5. Click **Save calendar**.

![The work calendar with time zone, start date, working days and Save calendar marked](images/admin/work-calendar.png)
*The time zone (1), the first day (2), the working days (3), then **Save calendar** (4).*

**Holidays and special days:**

1. Under **Holidays and special days**, choose the **Date** and type a **Name**.
2. For a day that is normally free but is worked this time (for example a make-up Saturday), tick **This is a working day**.
3. Click **Add to the list**.

![The holidays form with Date, Name and Add to the list marked](images/admin/work-calendar-holiday.png)
*Add a holiday: the date (1), its name (2), then **Add to the list** (3).*

> Add holidays **before** the day. If a holiday is added later, the finished day was already saved with the old rules. You can then correct it with **Finished days** (section 5.6).

### 4.2 The rules for daily updates

1. Open **Admin** → **Settings**.
2. **Employees must report by default** — **Yes** if everyone should send a daily update. You can still set single people to **Required** or **Exempt** later.
3. **Time spent on each entry is required** — **Yes** if people must type minutes for each piece of work.
4. **Daily deadline (optional)** — the time by which reports should be sent, for example 18:00. Without a deadline, reports count until the end of the day and **no reminders** are sent.
5. **Grace period in minutes** — extra time after the deadline before a report counts as late, for example 30.
6. **Edit window in working days** — how long people can still change a sent report. **1** means until the end of the next working day.
7. Click **Save policy**. Every change is kept under **History**.

![The Settings page with the reporting rules and Save policy marked](images/admin/reporting-policy.png)
*Who must report (1), the deadline (2), the grace period (3), the edit window (4), then **Save policy** (5).*

### 4.3 Reminders and alerts

Open **Admin** → **Reminders**. Each box is one kind of notification, for example **New or reassigned task**, **Task due soon**, **Task overdue** or **Daily update missing**.

For each one:

1. **Send this notification** — on or off for everyone.
2. **Also send by email** — also send it by email (people can still switch emails off for themselves under **Email choices**).
3. Change the **Email subject** and **Email text** if you like. The words in curly brackets, like `{{firstName}}`, are filled in for each person. **Reset email text** brings back the original.
4. Some boxes have extra settings, for example **How long before the due time (minutes)** or **Also tell the assignee’s manager**.
5. Click **Save** in that box.

![The Daily update missing reminder with Send this notification, Also send by email and Save marked](images/admin/reminders.png)
*One reminder: switch it on (1), also by email (2), then **Save** (3).*

![The whole Reminders and alerts page](images/admin/reminders-page.png)
*All reminders on one page.*

> **Missing daily update — tell the manager** is off at first. Switch it on only if your managers want an email when someone in their team has not reported.

### 4.4 Email

OlivePulse sends invitations, password resets and notification emails through your company’s mail server. Your IT team gives you its details.

1. Open **Admin** → **Email**.
2. Under **Mail server (SMTP)**, fill in the **Server**, the **Port** and the **Connection security** (usually **STARTTLS**, port 587).
3. Fill in the **User name (optional)** and **Password** of the mail account. The password is stored encrypted and never shown again.
4. Fill in the **Sender name** and the **Sender address** that people will see.
5. Tick **Send real emails with this server**.
6. Click **Save email settings**. OlivePulse asks for your password.

![The mail server form with its fields and Save email settings marked](images/admin/email-settings.png)
*The server (1), port (2), security (3), password (4), sender address (5), **Send real emails with this server** (6) and **Save email settings** (7). The small note under (6) is for your IT team.*

**Send a test email:** click **Send test email**. OlivePulse sends a short email to your own address. If it does not arrive within a few minutes, check the settings with your IT team.

![The Test email box with the Send test email button marked](images/admin/email-test.png)
*Always send a test email after changing the settings.*

The **Email log** shows every email: sent, waiting, failed (OlivePulse tries again several times) or given up.

![The email log](images/admin/email-log.png)
*The email log.*

### 4.5 Add people

Add people from the top of the company down: first the managers, then their teams. A manager must exist before you can choose them as someone’s manager.

1. Open **People** → **Employees** and click **New employee**.
2. Fill in **First name** and **Last name**. **Display name** and **Employee code** are suggested for you; change them if you like.
3. Fill in the **Work email**. The invitation goes there.
4. Choose the **Role**: **Admin**, **Manager** or **Employee**.
5. Choose the **Reporting manager**: the person this employee reports to.
6. Choose the **Daily report requirement**: **Inherit** (follow the company rule), **Required** or **Exempt**.
7. Click **Create and send invitation**.

![The New employee form with first name, work email, role, manager, requirement and the button marked](images/admin/employee-new.png)
*A new employee: name (1), work email (2), role (3), manager (4), daily reporting (5), then **Create and send invitation** (6).*

The person gets an email to choose their own password. **No password is ever sent by email.** Until they activate their account, they show as **Invited**. If the email got lost, click **Resend invitation**.

![The new employee’s page with “Employee created. An invitation was sent” and Resend invitation](images/admin/employee-invited.png)
*The new employee. **Resend invitation** sends a fresh link (the old one stops working).*

### 4.6 Permissions: what each role may do

The three roles decide **what** people may do. **Whose** records they see is fixed by the role: Admins see everyone, Managers their own team, Employees only themselves.

1. Open **Admin** → **Permissions**. Each row is one permission; the columns are **Admin**, **Manager** and **Employee**.
2. Tick or untick a box. Boxes with a lock cannot be changed (they are Admin-only or keep Admins able to manage access).

![The permissions table with one Manager permission marked](images/admin/permissions.png)
*For example: allow managers to record excused days for their own team.*

3. **Save 1 change** appears at the top. Click it — or **Discard** to undo.

![The permissions table after a change, with Discard and Save 1 change marked](images/admin/permissions-changed.png)
*Review your change, then save (2) or discard it (1).*

4. Type **Your password** and click **Confirm**.

![The Confirm your password window](images/admin/permissions-confirm.png)
*Changes to roles, permissions and the mail server need your password. OlivePulse does not ask again for 15 minutes.*

> Changes take effect at once for everyone with that role. They are recorded in the audit log.

## 5. Daily administration

### 5.1 Employees

Open **People** → **Employees**. Use the search box, **Status** (**Active**, **Inactive**, **All statuses**) and **Role** to find someone. Click a name to open their page.

![The employee list](images/admin/employees.png)
*Everyone in the company.*

### 5.2 One employee’s page

![Zara Khan’s page with Edit, Deactivate, role, manager, Sign out everywhere and Save requirement marked](images/admin/employee-detail.png)
*An employee’s page: **Edit** (1), **Deactivate** (2), change the role (3) or manager (4), **Sign out everywhere** (5) and their daily reporting (6).*

- **Edit** — change the name, employee code, job title, joining date, phone and work email. Click **Save changes**.
- **Change** next to the role — choose the new **Role** and click **Save role**. You need your password.
- **Change** next to the manager — choose the **New reporting manager** and click **Save**. People who report to this employee cannot be chosen.
- **Daily report requirement** — **Inherit**, **Required** or **Exempt**, then **Save requirement**. **Exempt** people never need to report and get no reminders.
- **Sign out everywhere** — ends all of their sessions, for example after a lost phone.
- **Daily updates** — opens their days and reports.
- **History** at the bottom — every change to this person.

![The Change role window](images/admin/employee-change-role.png)
*Changing someone’s role.*

![The Change manager window](images/admin/employee-change-manager.png)
*Changing someone’s manager.*

![The Edit employee form](images/admin/employee-edit.png)
*Editing an employee.*

### 5.3 When someone leaves: deactivate

1. Open the person’s page and click **Deactivate**.
2. If they have direct reports, choose who those people report to from now on.
3. If you like, type a **Reason (optional)**. It is saved in the audit log.
4. Click **Deactivate**.

![The Deactivate window with its explanation](images/admin/employee-deactivate.png)
*They are signed out everywhere and cannot sign in. Their tasks, reports and history are kept.*

To bring someone back, open their page (choose **Inactive** in **Status** to find them) and click **Reactivate**.

> Never delete or share accounts. Deactivate people who leave, and invite a new account for every new person.

### 5.4 Leave and other excused days

At your company, **Admins record leave**. Managers send you the details: who, which days and why.

1. Open **Work** → **Daily updates** and click the **Excused days** tab.
2. Click **Excuse days**.

![The Excused days tab with the Excuse days button marked](images/admin/excused-days.png)
*The excused days of everyone.*

3. Choose the **Person**.
4. Choose the **First day**, and for more than one day the **Last day (optional)**.
5. Choose the **Reason**: leave, sick, business trip, training or other.
6. If you like, add a **Note (optional)**. The person can see it.
7. Click **Excuse**.

![The Excuse days window with Person, First day, Last day, Reason and Excuse marked](images/admin/excuse-days-dialog.png)
*The person (1), the first day (2), the last day (3), the reason (4), then **Excuse** (5). Only working days in the range are recorded.*

Excused days never count as missing. To undo one, click the bin button next to it.

### 5.5 Correct a daily report

Only Admins can change a report after its edit window. Use it for real mistakes, for example when someone asks you to fix a wrong time.

1. Open the report (for example from the person’s **Daily updates**, or from the team monitor with **Read report**).
2. Click **Correct report**.

![A report with the Correct report button marked](images/admin/report-correct-button.png)
*The **Correct report** button on a report.*

3. Change what is wrong.
4. Type the **Reason for the correction**. It is required.
5. Click **Save correction**.

![The correction form with Reason for the correction and Save correction marked](images/admin/report-correct.png)
*Say why (1) and save the correction (2).*

The report keeps its original submission time and its late mark. Everyone who can read it sees that it was corrected, by whom and why.

### 5.6 Finished days and recalculating

Once a day’s deadline has passed, OlivePulse **saves** each person’s result for that day (submitted, late, missing, excused…). Later changes to the calendar, the rules or someone’s requirement do **not** change saved days. This keeps past reports stable.

Sometimes a mistake must be corrected, for example a holiday that was added too late, or someone who should have been exempt.

1. First fix the cause (add the holiday, or set the person to **Exempt**).
2. Open **Admin** → **Finished days**.
3. Under **Recalculate these dates**, choose the **First day** and **Last day** (at most 366 days, only days before today).
4. Click **Show what would change**. Nothing is changed yet: you see how many days and people would change.
5. If the preview is right, recalculate. OlivePulse asks for a reason and your password.

![The Finished days page with First day, Last day and Show what would change marked](images/admin/finished-days.png)
*Choose the dates (1, 2) and look at the preview first (3). Here nothing would change.*

> Reports and excused days are never touched; only the saved results are judged again with today’s rules. Every recalculation is recorded.

### 5.7 New projects

Only Admins create projects (unless you allowed managers in **Permissions**).

1. Open **Work** → **Projects** and click **New project**.
2. Type the **Name**. A **Project code** is suggested.
3. Choose the **Owner**: the manager who looks after the project.
4. Choose the **Status**, **Priority** and dates, then click **Create project**.

![The New project form with Name, Project code, Owner and Create project marked](images/admin/project-new.png)
*A new project: name (1), code (2), owner (3), then **Create project** (4). The owner then adds members and tasks.*

### 5.8 Project Leads

The owner of a project is always its **Lead**. Only an **Admin** can make other members Leads — on the project’s page, change the member’s role to **Lead** (or choose **Lead** in **Add member**).

![The Members part of a project with a member’s role and Add member marked](images/admin/project-leads.png)
*A member’s role (1) and **Add member** (2). The new Lead gets a notification.*

A Lead — whatever their role, also an Employee — can, inside that project only:

- give its tasks to **anyone in the company**; someone outside the project becomes a member automatically (it is in the project’s history);
- change, reassign, cancel and approve all its tasks;
- add **sub-projects** and choose who leads them. A sub-project has the main project’s owner, and the main project’s Leads look after it.

> Choose Leads with care: a Lead can give work to managers and to people outside their own team. When a project is archived (with its sub-projects), the Leads’ rights there end.

### 5.9 Files

People can attach files to tasks (up to 10) and to daily updates (up to 5): PDF, pictures, Word, Excel, PowerPoint, text and CSV, up to 10 MB each. The server checks every file’s real type, so a renamed program is refused.

- **Who sees them:** task files — everyone who can see the task; daily update files — like the report itself (the author, their managers once it is submitted, and Admins). Being in a project never shows someone’s daily updates.
- **Removing a file:** on a task’s **Files** part, use the bin button. On someone’s submitted daily update, open the report and use the bin button under **Files**. For someone else’s file you must give a **reason**; it is shown in the task’s activity or as a correction in the report’s history.

![The Files part of a submitted daily update, seen by an Admin, with the remove button marked](images/admin/report-remove-file.png)
*Remove a file, for example one with private data (1). You give the reason in the next window.*

- A removed file disappears at once and is deleted from the server 30 days later.
- In **Permissions** you can switch these off for a role: **Add and remove files on tasks you can edit** and **Add and remove files on own daily reports**.
- Files are included in the nightly backup.

## 6. Reports

Open **Reports**. As an Admin you see everyone. There are six reports:

| Report | What it tells you |
|---|---|
| **Daily submission register** | For each person: expected days, submitted, on time, late, missing, excused and compliance. |
| **Employee work summary** | For each person: tasks given, completed, overdue, logged time, blockers and missing days. |
| **Task performance** | For each task: status, how long it took and how often it was reopened. |
| **Project progress** | For each project: how far it is, open and overdue tasks and the remaining estimate. |
| **Team capacity** | For each person: open, blocked and overdue work and their share of it. |
| **Activity** | Admins only: what happened to tasks and projects, by whom and when. |

Choose the **Period** and the filters, click a column title to sort, and click a number to see the records behind it. **Download CSV** gives you exactly the rows on the screen, as a file for Excel. Every download is recorded.

![The Daily submission register for the whole company](images/admin/reports-register.png)
*The daily submission register.*

**The Activity report:** choose the **Period**, then filter by **About** (who the change was about), **Done by** (who did it), **Project** and **Event** (for example **Task status changed**).

![The Activity report with Period, About, Done by, Event and Download CSV marked](images/admin/reports-activity.png)
*The period (1), about whom (2), by whom (3), which event (4), and **Download CSV** (5).*

## 7. The audit log

Open **Admin** → **Audit log**. It lists everything important: sign-ins, people created or changed, roles and permissions, settings, corrections, downloads and more. Filter by **Action** and by date (**From**, **To**).

![The audit log with the Action and From filters marked](images/admin/audit-log.png)
*The audit log. Entries can never be changed or deleted.*

## 8. All sessions

Open **Admin** → **All sessions** to see everyone who is signed in, on which device and since when. Search for a person, and click **Sign out** to end a session — for example when someone lost a phone or left a shared computer signed in.

![The All sessions page](images/admin/all-sessions.png)
*Everyone who is signed in.*

## 9. System status

Open **Admin** → **System status** (or look at **System health** on your home page). It checks:

- **Connections** — the web app, the server and the database.
- **Background worker** — the part of OlivePulse that sends notifications and reminders and saves finished days. It should say **Running**.
- **Email** — whether emails are going out, and how many failed in the last 24 hours.

Click **Check again** to refresh. Some lines show technical names; they are meant for your IT team.

![The System status page](images/admin/system-status.png)
*Everything is connected and running.*

> If the background worker is not running, reminders and notifications stop. If emails keep failing, check **Email** (section 4.4). In both cases, tell your IT team.

## 10. Two-step sign-in

Two-step sign-in protects your Admin account: after your password, OlivePulse also asks for a 6-digit code from an app on your phone. Someone who learns your password still cannot sign in. It is available to Admins, and strongly recommended.

> **Keep at least two Admin accounts**, each with its own person and its own phone. If one Admin loses their phone and their recovery codes, the other can help (section 10.5).

### 10.1 Turn it on

You need an authenticator app on your phone, for example Microsoft Authenticator or Google Authenticator.

1. Open your account menu → **Two-step sign-in**.
2. Click **Turn on two-step sign-in** and type your password.

![The Two-step sign-in page with Turn on two-step sign-in marked](images/admin/two-step-off.png)
*Two-step sign-in is off.*

3. In the app, add an account and **scan the QR code**. (Or type the key shown under it.)
4. Type the 6-digit code the app shows into **Code from the app**.
5. Click **Confirm and turn on**.

![Connect your authenticator app: the QR code, the code field and Confirm and turn on marked](images/admin/two-step-connect.png)
*Scan the QR code (1), type the code from the app (2), then **Confirm and turn on** (3). The QR code and key are blurred in this guide — never share yours.*

### 10.2 Save your recovery codes

OlivePulse now shows **10 recovery codes**, only this once. Each code lets you sign in once without your phone.

1. Click **Copy** or **Download as a text file**, and keep them somewhere safe, away from your phone (for example in a password manager).
2. Tick **I have saved these codes**.
3. Click **Done**.

![Save your recovery codes, with I have saved these codes and Done marked](images/admin/two-step-recovery-codes.png)
*Save the codes, tick the box (1) and click **Done** (2). The codes are blurred in this guide.*

![Two-step sign-in is on, with Make new recovery codes and Turn off two-step sign-in marked](images/admin/two-step-on.png)
*Two-step sign-in is on. You can make new recovery codes (1) or turn it off (2); both ask for your password and a code.*

### 10.3 Sign in with a code

1. Sign in with your email and password as usual.
2. Open the authenticator app and type the 6-digit **Code** for OlivePulse.
3. Click **Continue**.

![The Two-step sign-in step with the Code field and Continue marked](images/admin/two-step-sign-in.png)
*Type the code from your app (1) and click **Continue** (2).*

**No phone with you?** Click **Use a recovery code instead** and type one of your saved codes. Each code works only once. Make new codes when you are running low.

### 10.4 Turn it off or make new codes

Open your account menu → **Two-step sign-in**. **Make new recovery codes** replaces all your old codes. **Turn off two-step sign-in** switches it off. Both ask for your password and a code. You get an email each time, so you notice if someone else did it.

### 10.5 Remove it for another Admin

When another Admin has lost their phone **and** their recovery codes:

1. Make sure it is really them (for example by phone or in person).
2. Open their page in **People** → **Employees** and click **Remove two-step sign-in**.

![Lucas Silva’s page with Remove two-step sign-in marked](images/admin/two-step-remove-button.png)
*The **Remove two-step sign-in** button on another Admin’s page.*

3. If you like, type a **Reason (optional)**, then click **Remove** and confirm with your password.

![The Remove two-step sign-in window](images/admin/two-step-remove-dialog.png)
*They get an email, and it is recorded. They can then sign in with their password and turn it on again with their new phone.*

You cannot remove your own two-step sign-in this way. If the only Admin is locked out, your IT team can remove it on the server.

## 11. Your own work and the team

Admins have a home page, daily updates and tasks like everyone else, and can see everyone’s work:

- **Work** → **Daily updates**: your own **Today** and **My history**, and the **Team** tab for everyone’s daily updates (one day or a period), with **Read report** to open any report.
- **Work** → **Tasks**: **My tasks**, **Team tasks**, **All tasks** and the **Board**. You can give tasks to anyone, reassign them and review finished work.
- **People** → **Reporting tree**: who reports to whom in the whole company.

The Manager guide explains these pages step by step.

## 12. Your account

Open your account menu:

- **Profile** — your display name and phone.
- **Password** — change your password (current password, then the new one twice).
- **Two-step sign-in** — see section 10.
- **Email choices** — which emails you receive.
- **Sessions** — where you are signed in; **Sign out other devices** if you are unsure.

> Always use **Sign out** on a shared computer. OlivePulse also signs you out by itself after a while without activity.

## 13. Common questions

**A new employee didn’t get the invitation.**
Check the address on their page, then click **Resend invitation**. Check **Email** → the email log: if emails fail, check the mail server settings and send a test email.

**The test email does not arrive.**
Check the server, port, security, user name and password with your IT team. Look in the email log for the error. Check the spam folder of your mailbox.

**Someone is in the wrong team.**
Open their page and **Change** the manager. Their reports and tasks stay; their new manager sees them from now on.

**A report shows as late, but it was not their fault.**
If the deadline or the calendar was wrong, fix it and use **Finished days** to recalculate. If only one report needs a change, use **Correct report**. A correction keeps the original late mark; recalculating changes how the day is judged.

**We forgot to add a holiday.**
Add it under **Work calendar**, then recalculate those dates under **Finished days**.

**Someone was on leave.**
Record the days on the **Excused days** tab (section 5.4). Managers send you the details.

**A manager can’t see a page or do something.**
Check **Permissions**. Remember that managers only see their own team.

**I lost my phone.**
Sign in with a recovery code (**Use a recovery code instead**), then turn two-step sign-in off and on again with your new phone. If you have no recovery codes either, ask another Admin to remove it (section 10.5).

**The code from my phone app doesn’t work.**
Check that you use the code for OlivePulse, and type it before it changes (every 30 seconds). Each code works only once. Make sure the time on your phone is set automatically — a wrong clock gives wrong codes.

**Reminders stopped.**
Check **System status**: the background worker must be **Running**. Also check that a **Daily deadline** is set in **Settings** — without one, no missing-update reminders are sent.

**Someone left the company.**
**Deactivate** them (section 5.3). Never delete or share accounts.

## 14. Words used in OlivePulse

| Word | Meaning |
|---|---|
| **Lead** | A member who plans a project: they can give its tasks to anyone and add sub-projects. Only an Admin makes someone a Lead. |
| **Sub-project** | A smaller part of a project, with its own Leads, members and tasks. |
| **File** (attachment) | A document or picture added to a task or a daily update, up to 10 MB. |
| **Role** | Admin, Manager or Employee. Decides what someone may do and whose records they see. |
| **Permission** | One thing a role may do, set on the **Permissions** page. |
| **Scope** | Whose records a role sees: everyone, own team, or only themselves. |
| **Reporting manager** | The person someone reports to. Builds the reporting tree. |
| **Invited** | An account whose person has not chosen a password yet. |
| **Deactivated** / **Inactive** | Someone who left. They cannot sign in; their history is kept. |
| **Daily update** (or report) | A short note about what someone did on a working day. |
| **Deadline** and **grace period** | The time by which reports are due, plus the extra minutes before they count as late. |
| **Edit window** | How long people can still change a sent report. |
| **Required / Exempt / Inherit** | Must report / never needs to report / follows the company rule. |
| **Excused day** | A day someone did not need to report: leave, sickness, a trip, training. |
| **Finished day** | A past day whose result is saved and no longer changes by itself. |
| **Recalculate** | Judge saved days again with today’s rules, to correct a mistake. |
| **Correction** | An Admin’s change to a report after its edit window, with a reason. |
| **Compliance** | The share of expected days that have a report. |
| **Audit log** | The permanent record of important actions. |
| **Session** | A computer or phone where someone is signed in. |
| **Background worker** | The part of OlivePulse that sends reminders and saves finished days. |
| **SMTP / mail server** | The service that sends OlivePulse’s emails. |
| **Two-step sign-in** | Password plus a 6-digit code from a phone app. |
| **Recovery code** | A one-time code to sign in without your phone. |
| **CSV** | A simple file of rows and columns that Excel can open. |
