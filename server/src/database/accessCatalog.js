/**
 * The permission catalog: single source of truth for roles, modules, resources, permissions
 * and the default role → permission mapping. Used by the seeders and the tests.
 * Documented in docs/architecture/roles-and-access.md — keep both in sync.
 *
 * Permission key = "<resource code>.<action code>", e.g. "employees.view".
 * Later stages add their own modules in a new seeder; never edit a seeder that has already run.
 */

export const ROLES = [
  { code: 'ADMIN', name: 'Admin', dataScope: 'ALL' },
  { code: 'MANAGER', name: 'Manager', dataScope: 'SELF_AND_DESCENDANTS' },
  { code: 'EMPLOYEE', name: 'Employee', dataScope: 'SELF' },
  // Stage 15A (row 184): HRMS staff roles — company-wide data, HRMS permissions only.
  { code: 'HR_ADMIN', name: 'HR Admin', dataScope: 'ALL' },
  { code: 'PAYROLL_ADMIN', name: 'Payroll Admin', dataScope: 'ALL' },
];

export const STAGE_2_MODULES = [
  {
    code: 'employees',
    title: 'Employees',
    sortOrder: 10,
    resources: [
      {
        code: 'employees',
        type: 'PAGE',
        label: 'Employees',
        actions: {
          view: 'List, search and view employees in scope',
          create: 'Create an employee and send a login invitation',
          update: 'Edit employee profile fields',
          change_manager: 'Change the reporting manager',
          change_status: 'Activate or deactivate an employee',
          set_report_policy: 'Set the daily-report requirement override',
          resend_invite: 'Resend the account activation link',
          view_tree: 'View the reporting tree',
        },
      },
      {
        code: 'profile',
        type: 'PAGE',
        label: 'My profile',
        actions: { update_own: 'Edit own safe profile fields' },
      },
    ],
  },
  {
    code: 'access',
    title: 'Access control',
    sortOrder: 80,
    resources: [
      {
        code: 'access',
        type: 'PAGE',
        label: 'Permission matrix',
        actions: { view: 'View roles and permissions', configure: 'Change role permissions' },
      },
      {
        code: 'users',
        type: 'ACTION',
        label: 'User accounts',
        actions: { change_role: "Change a user's role" },
      },
      {
        code: 'audit',
        type: 'PAGE',
        label: 'Audit log',
        actions: { view: 'View the audit log' },
      },
      {
        code: 'sessions',
        type: 'PAGE',
        label: 'Sessions',
        actions: {
          view_own: 'View own sessions',
          revoke_own: 'Sign out own sessions',
          manage: "View and revoke anyone's sessions",
        },
      },
      {
        code: 'system',
        type: 'PAGE',
        label: 'System status',
        actions: { view_status: 'View API and database status' },
      },
    ],
  },
];

/** Default grants. ADMIN receives every permission in the catalog. */
export const STAGE_2_ROLE_GRANTS = {
  MANAGER: ['employees.view', 'employees.view_tree', 'profile.update_own', 'sessions.view_own', 'sessions.revoke_own'],
  EMPLOYEE: ['employees.view', 'profile.update_own', 'sessions.view_own', 'sessions.revoke_own'],
};

/** Stage 3A: projects (docs/architecture/stage-3-plan.md). Seeded by …-projects-catalog.js. */
export const STAGE_3A_MODULES = [
  {
    code: 'projects',
    title: 'Projects',
    sortOrder: 20,
    resources: [
      {
        code: 'projects',
        type: 'PAGE',
        label: 'Projects',
        actions: {
          view: 'View projects in scope',
          create: 'Create a project',
          update: 'Edit details of own projects (Admin: all)',
          archive: 'Archive or restore own projects (Admin: all)',
          manage_members: 'Add or remove members of own projects (Admin: all)',
        },
      },
    ],
  },
];

/** Default grants for Stage 3A. ADMIN receives every permission. Owner-only rules are enforced in the service. */
export const STAGE_3A_ROLE_GRANTS = {
  MANAGER: ['projects.view', 'projects.update', 'projects.archive', 'projects.manage_members'],
  EMPLOYEE: ['projects.view'],
};

/**
 * Stage 3B: tasks (docs/architecture/stage-3-plan.md). Seeded by …-tasks-catalog.js.
 * Comments come in 3C and attachments (P1) later, each with its own seeder.
 */
export const STAGE_3B_MODULES = [
  {
    code: 'tasks',
    title: 'Tasks',
    sortOrder: 30,
    resources: [
      {
        code: 'tasks',
        type: 'PAGE',
        label: 'Tasks',
        actions: {
          view: 'View tasks in scope',
          create: 'Create a task',
          update: 'Edit task details',
          assign: 'Choose or change the assignee (Managers: self and team; Employees: self only)',
          transition: 'Change task status',
        },
      },
    ],
  },
];

/** Default grants for Stage 3B. Who may act on which task (creator, assignee, manager) is enforced in the service. */
export const STAGE_3B_ROLE_GRANTS = {
  MANAGER: ['tasks.view', 'tasks.create', 'tasks.update', 'tasks.assign', 'tasks.transition'],
  // tasks.assign is "self only" for Employees (assignment matrix, Section 3.3).
  EMPLOYEE: ['tasks.view', 'tasks.create', 'tasks.update', 'tasks.assign', 'tasks.transition'],
};

/**
 * Stage 3C: comments, an extra action on the existing tasks resource. Seeded by …-task-comments-catalog.js,
 * whose "down" removes only this permission (the tasks module itself belongs to 3B).
 */
export const STAGE_3C_MODULES = [
  {
    code: 'tasks',
    title: 'Tasks',
    sortOrder: 30,
    resources: [{ code: 'tasks', type: 'PAGE', label: 'Tasks', actions: { comment: 'Comment on tasks you can see' } }],
  },
];

export const STAGE_3C_ROLE_GRANTS = {
  MANAGER: ['tasks.comment'],
  EMPLOYEE: ['tasks.comment'],
};

/**
 * Stage 4A: daily reports and company settings (docs/architecture/stage-4-plan.md). Seeded by
 * …-daily-reporting-catalog.js. 4B adds viewing others' reports, compliance and corrections; 4D adds email.
 */
export const STAGE_4A_MODULES = [
  {
    code: 'daily_reports',
    title: 'Daily updates',
    sortOrder: 40,
    resources: [
      {
        code: 'daily_reports',
        type: 'PAGE',
        label: 'Daily updates',
        actions: {
          submit_own: 'Write, submit and edit own daily reports',
          manage_exceptions: 'Record excused days (Managers: own team only)',
        },
      },
    ],
  },
  {
    code: 'settings',
    title: 'Company settings',
    sortOrder: 70,
    resources: [
      {
        code: 'settings',
        type: 'PAGE',
        label: 'Company settings and reporting policy',
        actions: { view: 'View company settings', configure: 'Change company settings and reporting policy' },
      },
      {
        code: 'work_calendar',
        type: 'PAGE',
        label: 'Work calendar',
        actions: { configure: 'Change the time zone, working days and holidays' },
      },
    ],
  },
];

export const STAGE_4A_ROLE_GRANTS = {
  MANAGER: ['daily_reports.submit_own'],
  EMPLOYEE: ['daily_reports.submit_own'],
};

/**
 * Stage 4B: team oversight — extra actions on the daily_reports resource. Seeded by
 * …-daily-report-oversight-catalog.js, whose "down" removes only these permissions.
 */
export const STAGE_4B_MODULES = [
  {
    code: 'daily_reports',
    title: 'Daily updates',
    sortOrder: 40,
    resources: [
      {
        code: 'daily_reports',
        type: 'PAGE',
        label: 'Daily updates',
        actions: {
          view: 'Read submitted reports of people in scope (Managers: their reporting tree)',
          view_compliance: 'See who submitted, is late, missing or excused (team monitor)',
          correct: 'Correct a submitted report with a visible reason (Admin only)',
        },
      },
    ],
  },
];

export const STAGE_4B_ROLE_GRANTS = {
  MANAGER: ['daily_reports.view', 'daily_reports.view_compliance'],
  EMPLOYEE: [],
};

/**
 * Stage 4C: notifications (docs/architecture/stage-4-plan.md). Seeded by …-notifications-catalog.js.
 * The delivery monitor (notifications.view_deliveries) comes with email in 4D.
 */
export const STAGE_4C_MODULES = [
  {
    code: 'notifications',
    title: 'Notifications',
    sortOrder: 50,
    resources: [
      {
        code: 'notifications',
        type: 'PAGE',
        label: 'Notifications',
        actions: {
          view_own: 'See and mark your own notifications',
          configure_rules: 'Switch reminders and alerts on or off and set their timing',
        },
      },
    ],
  },
];

export const STAGE_4C_ROLE_GRANTS = {
  MANAGER: ['notifications.view_own'],
  EMPLOYEE: ['notifications.view_own'],
};

/** Stage 4D: email server set-up and the delivery log (Admin only). Seeded by …-email-catalog.js. */
export const STAGE_4D_MODULES = [
  {
    code: 'notifications',
    title: 'Notifications',
    sortOrder: 50,
    resources: [
      {
        code: 'notifications',
        type: 'PAGE',
        label: 'Notifications',
        actions: { view_deliveries: 'See the email delivery log' },
      },
    ],
  },
  {
    code: 'settings',
    title: 'Company settings',
    sortOrder: 70,
    resources: [
      {
        code: 'email_settings',
        type: 'PAGE',
        label: 'Email server',
        actions: { configure: 'Set up the email server and send a test email' },
      },
    ],
  },
];

/**
 * Stage 4E: re-judging saved past days with today's rules (D-73, Admin only — never grantable).
 * Seeded by …-compliance-freeze-catalog.js.
 */
export const STAGE_4E_MODULES = [
  {
    code: 'daily_reports',
    title: 'Daily updates',
    sortOrder: 40,
    resources: [
      {
        code: 'daily_reports',
        type: 'PAGE',
        label: 'Daily updates',
        actions: { recalculate: "Recalculate saved past days with today's rules (Admin only)" },
      },
    ],
  },
];

/**
 * Stage 5A: reports and CSV exports (docs/architecture/stage-5-plan.md, D-75). Every report uses the caller's
 * data scope. Seeded by …-reports-catalog.js.
 */
export const STAGE_5A_MODULES = [
  {
    code: 'reports',
    title: 'Reports',
    sortOrder: 60,
    resources: [
      {
        code: 'reports',
        type: 'PAGE',
        label: 'Reports',
        actions: {
          view: 'See reports for the people in scope (Employees: only themselves)',
          export: 'Download reports as CSV (same rows and access rules as the screen)',
        },
      },
    ],
  },
];

export const STAGE_5A_ROLE_GRANTS = {
  MANAGER: ['reports.view', 'reports.export'],
  EMPLOYEE: ['reports.view'],
};

/**
 * Stage 5D-1: remove someone's two-step sign-in after a lost phone (D-90). Admin only — never grantable.
 * Seeded by …-mfa-catalog.js.
 */
export const STAGE_5D_MODULES = [
  {
    code: 'access',
    title: 'Access control',
    sortOrder: 80,
    resources: [
      {
        code: 'users',
        type: 'ACTION',
        label: 'User accounts',
        actions: { reset_mfa: "Remove another person's two-step sign-in (lost phone)" },
      },
    ],
  },
];

/**
 * Leads, sub-projects and attachments (docs/architecture/stage-6-plan.md, D-103): an extra "attach" action on the
 * tasks and daily_reports resources, so an Admin can switch uploads off per role. Seeded by
 * …-lead-attachments-catalog.js, whose "down" removes only these permissions.
 */
export const STAGE_6_MODULES = [
  {
    code: 'tasks',
    title: 'Tasks',
    sortOrder: 30,
    resources: [
      {
        code: 'tasks',
        type: 'PAGE',
        label: 'Tasks',
        actions: { attach: 'Add and remove files on tasks you can edit' },
      },
    ],
  },
  {
    code: 'daily_reports',
    title: 'Daily updates',
    sortOrder: 40,
    resources: [
      {
        code: 'daily_reports',
        type: 'PAGE',
        label: 'Daily updates',
        actions: { attach: 'Add and remove files on own daily reports' },
      },
    ],
  },
];

export const STAGE_6_ROLE_GRANTS = {
  MANAGER: ['tasks.attach', 'daily_reports.attach'],
  EMPLOYEE: ['tasks.attach', 'daily_reports.attach'],
};

/**
 * Stage 7A — HRMS foundation (docs/architecture/stage-7-attendance-plan.md). Every permission of the 'hrms' module
 * is removed from a user whose HRMS access is off (employee_module_access), see MODULE_GROUPS.
 */
export const STAGE_7A_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      { code: 'hrms', type: 'PAGE', label: 'HRMS home', actions: { view: 'Open the HRMS module and its home page' } },
      {
        code: 'entities',
        type: 'PAGE',
        label: 'Entities',
        actions: {
          view: 'View all entities and their details',
          manage: 'Create and edit entities, assign employees to entities',
        },
      },
      {
        code: 'module_access',
        type: 'ACTION',
        label: 'Module access',
        actions: { manage: 'Turn Tasks and HRMS on or off for an employee' },
      },
    ],
  },
];

export const STAGE_7A_ROLE_GRANTS = {
  MANAGER: ['hrms.view'],
  EMPLOYEE: ['hrms.view'],
};

/** Stage 7B — shifts, weekly offs, holidays and the work schedule (rows 39–48). Same 'hrms' module. */
export const STAGE_7B_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'shifts',
        type: 'PAGE',
        label: 'Shifts',
        actions: { view: 'View the shifts of an entity', manage: 'Create and edit shifts and weekly offs' },
      },
      {
        code: 'shift_assignments',
        type: 'PAGE',
        label: 'Shift assignments',
        actions: {
          view: 'View shift assignments of people in scope',
          manage: 'Assign shifts (single, bulk, temporary) and end or cancel assignments',
        },
      },
      {
        code: 'holidays',
        type: 'PAGE',
        label: 'Holidays',
        actions: { manage: 'Add, edit and remove the holidays of an entity' },
      },
      {
        code: 'work_schedule',
        type: 'PAGE',
        label: 'Shift and holiday calendar',
        actions: {
          view_own: 'View own shifts, weekly offs and holidays',
          view_team: 'View the calendar of people in scope',
        },
      },
    ],
  },
];

export const STAGE_7B_ROLE_GRANTS = {
  MANAGER: ['shifts.view', 'shift_assignments.view', 'work_schedule.view_own', 'work_schedule.view_team'],
  EMPLOYEE: ['work_schedule.view_own'],
};

/** Stage 7C — attendance statuses and policies (rows 49–54). Same 'hrms' module. */
export const STAGE_7C_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'attendance_policies',
        type: 'PAGE',
        label: 'Attendance policies',
        actions: {
          view: 'View attendance statuses and policies, and try a policy on sample punches',
          manage: 'Create and edit attendance policies and employee overrides',
        },
      },
    ],
  },
];

export const STAGE_7C_ROLE_GRANTS = {};

/** Stage 7D — attendance days: view, manual entry and corrections, recalculation (rows 86–108, 132). */
export const STAGE_7D_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'attendance',
        type: 'PAGE',
        label: 'Attendance',
        actions: {
          view_own: 'View own attendance, punches and corrections (read-only)',
          view_team: 'View the attendance of people in scope',
          manage: 'Enter and correct attendance (Manage Attendance); a reason is required',
          recalculate: 'Recalculate attendance days of an entity',
        },
      },
    ],
  },
];

/** Stage 7E — Excel attendance import (rows 103–106). */
export const STAGE_7E_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'attendance_imports',
        type: 'PAGE',
        label: 'Attendance import',
        actions: {
          manage: 'Download the template, upload and submit attendance files, see the import history',
          approve: 'Approve or reject submitted attendance files (approved rows are applied)',
        },
      },
    ],
  },
];

export const STAGE_7E_ROLE_GRANTS = {};

/** Stage 7F — month approval and lock, attendance reports (rows 98, 99, 173, 174, 181, 182). */
export const STAGE_7F_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'attendance_months',
        type: 'ACTION',
        label: 'Attendance month approval',
        actions: { approve: 'Approve, lock and reopen (with a reason) the attendance month of an entity' },
      },
      {
        code: 'attendance_reports',
        type: 'REPORT',
        label: 'Attendance reports',
        actions: { view: 'View and download attendance reports of people in scope' },
      },
    ],
  },
];

export const STAGE_7F_ROLE_GRANTS = { MANAGER: ['attendance_reports.view'] };

/** Stage 8A — leave setup and balances (rows 109–116, 120). Same 'hrms' module. */
export const STAGE_8A_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'leave_setup',
        type: 'PAGE',
        label: 'Leave types and policies',
        actions: {
          view: 'View leave types and leave policies',
          manage: 'Create and edit leave types, policies and employee overrides',
        },
      },
      {
        code: 'leave_balances',
        type: 'PAGE',
        label: 'Leave balances',
        actions: {
          view_own: 'View own leave balances and their entries',
          view_team: 'View the leave balances of people in scope',
          adjust: 'Enter opening balances and manual credit / debit adjustments (reason required)',
        },
      },
    ],
  },
];

export const STAGE_8A_ROLE_GRANTS = {
  MANAGER: ['leave_balances.view_own', 'leave_balances.view_team'],
  EMPLOYEE: ['leave_balances.view_own'],
};

/** Stage 8C — leave requests (rows 117–119, 134). */
export const STAGE_8C_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'leave_requests',
        type: 'PAGE',
        label: 'Leave requests',
        actions: {
          apply: 'Apply for own leave and cancel own requests',
          view_team: 'View the leave requests of people in scope',
          approve: 'Approve or reject the leave of people who report to you',
          approve_all: 'Approve, reject or cancel the leave of anyone in scope (HR)',
        },
      },
    ],
  },
];

export const STAGE_8C_ROLE_GRANTS = {
  MANAGER: ['leave_requests.apply', 'leave_requests.view_team', 'leave_requests.approve'],
  EMPLOYEE: ['leave_requests.apply'],
};

/** Stage 9 — biometric devices, collectors and mapping (rows 32, 59–85). Admin-only by default. */
export const STAGE_9A_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'biometric',
        type: 'PAGE',
        label: 'Biometric devices',
        actions: {
          view: 'View devices, collectors, employee device IDs, sync history and raw punches',
          manage: 'Add and change devices and collectors, create or revoke collector keys, map employees',
        },
      },
    ],
  },
];

export const STAGE_9A_ROLE_GRANTS = {};

/** Stage 10A — salary setup (rows 140–143). Admin-only by default (decision 4); grantable via the matrix. */
export const STAGE_10A_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'payroll_setup',
        type: 'PAGE',
        label: 'Salary setup',
        actions: {
          view: 'View salary components and salary structures',
          manage: 'Create and change salary components and salary structures',
        },
      },
      {
        code: 'salaries',
        type: 'PAGE',
        label: 'Employee salaries',
        actions: {
          view: "View employees' salaries, revisions, holds and payroll profiles (confidential)",
          manage: 'Propose salaries and revisions, hold or release salary, edit payroll profiles and bank details',
          approve: 'Approve or reject proposed salaries and revisions',
        },
      },
    ],
  },
];

export const STAGE_10A_ROLE_GRANTS = {};

/** Stage 10C — payroll months: create, readiness, calculate (rows 150–154, 161). Admin-only by default. */
export const STAGE_10C_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'payroll_runs',
        type: 'PAGE',
        label: 'Payroll processing',
        actions: {
          view: 'View payroll months, readiness and calculated pay of people in scope (confidential)',
          process: 'Create payroll months and calculate or recalculate draft payroll',
        },
      },
    ],
  },
];

export const STAGE_10C_ROLE_GRANTS = {};

/** Stage 10D — manual penalties, adjustments (incl. TDS) and loans (rows 148, 155–157). Admin-only by default. */
export const STAGE_10D_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'payroll_entries',
        type: 'PAGE',
        label: 'Penalties, adjustments and loans',
        actions: {
          view: 'View penalties, one-time adjustments and loans of people in scope (confidential)',
          manage: 'Propose penalties and amendments, enter or import adjustments, set up loans',
          approve: 'Approve, reject or reverse penalties; approve adjustments and loans',
        },
      },
    ],
  },
];

export const STAGE_10D_ROLE_GRANTS = {};

/** Stage 10E — approve, lock and reopen payroll; the payroll register (rows 158–160, 162). Admin-only by default. */
export const STAGE_10E_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'payroll_runs',
        type: 'PAGE',
        label: 'Payroll processing',
        actions: {
          approve: 'Approve, lock and reopen payroll months',
          export: 'Download the payroll and deduction register (Excel)',
        },
      },
    ],
  },
];

export const STAGE_10E_ROLE_GRANTS = {};

/** Stage 10F — payslips, payment status and the employee's own payroll (rows 136–138, 163–165). */
export const STAGE_10F_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'payslips',
        type: 'PAGE',
        label: 'Payslips',
        actions: {
          publish: 'Publish and withdraw payslips of approved payroll',
          view_own: 'See my own published payroll months, deductions and payslips',
        },
      },
      {
        code: 'payroll_payments',
        type: 'PAGE',
        label: 'Salary payments',
        actions: {
          manage: 'Record salary as paid, pending or on hold, with date and reference',
        },
      },
    ],
  },
];

export const STAGE_10F_ROLE_GRANTS = {
  MANAGER: ['payslips.view_own'],
  EMPLOYEE: ['payslips.view_own'],
};

/** Stage 10G — payroll queries, bank export, full and final settlement (rows 139, 166–168). */
export const STAGE_10G_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'payroll_queries',
        type: 'PAGE',
        label: 'Payroll queries',
        actions: {
          raise_own: 'Ask payroll about my own published payroll month',
          respond: 'Answer payroll queries of people in scope',
        },
      },
      {
        code: 'payroll_payments',
        type: 'PAGE',
        label: 'Salary payments',
        actions: { export_bank: 'Make the bank payment file (contains bank account numbers)' },
      },
      {
        code: 'final_settlements',
        type: 'PAGE',
        label: 'Full and final settlement',
        actions: {
          view: 'View full and final settlements of people in scope (confidential)',
          manage: 'Work out full and final settlements',
          approve: 'Approve, mark paid or cancel full and final settlements',
        },
      },
    ],
  },
];

/** Stage 11A — organisation masters (rows 13–20, 22). Admin-only by default; viewing grantable. */
export const STAGE_11A_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'org_masters',
        type: 'PAGE',
        label: 'Organisation',
        actions: {
          view: 'View locations, departments, designations, employee types, grades, cost centres, statuses and document types',
          manage: 'Create, edit, activate and deactivate organisation master records',
        },
      },
    ],
  },
];

export const STAGE_11A_ROLE_GRANTS = {};

/** Stage 11B — the employee HR profile (rows 25–27, 29, 30). Everyone sees their own; HR sees people in scope. */
export const STAGE_11B_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'employee_hr',
        type: 'PAGE',
        label: 'Employee HR profile',
        actions: {
          view_own: 'See my own HR profile and edit my contact and emergency details',
          view: 'See the HR profile (personal details, employment history) of people in scope',
          manage: 'Edit personal details and add employment records (joining, promotion, transfer, separation)',
        },
      },
    ],
  },
];

export const STAGE_11B_ROLE_GRANTS = {
  MANAGER: ['employee_hr.view_own'],
  EMPLOYEE: ['employee_hr.view_own'],
};

/** Stage 11C — employee documents (rows 35, 36). Everyone sees their own; HR sees and manages people in scope. */
export const STAGE_11C_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'employee_documents',
        type: 'PAGE',
        label: 'Employee documents',
        actions: {
          view_own: 'See my own documents and upload the document types employees may upload',
          view: 'See the documents of people in scope and the list of expiring documents',
          manage: 'Upload, replace, review and remove employee documents',
        },
      },
    ],
  },
];

export const STAGE_11C_ROLE_GRANTS = {
  MANAGER: ['employee_documents.view_own'],
  EMPLOYEE: ['employee_documents.view_own'],
};

/**
 * Stage 11D — entity statutory profile (row 9) and the group overview (row 12). The group profile and the financial
 * year use the existing entities.view / entities.manage; imports use org_masters.manage or employees.create.
 */
export const STAGE_11D_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'entity_statutory',
        type: 'PAGE',
        label: 'Entity statutory profile',
        actions: {
          view: 'See the registration and tax references of the entities',
          manage: 'Edit the registration and tax references of the entities',
        },
      },
      {
        code: 'group_overview',
        type: 'PAGE',
        label: 'Group overview',
        actions: {
          view: 'See headcount, attendance and leave per entity (payroll totals need payroll access too)',
        },
      },
    ],
  },
];

export const STAGE_11D_ROLE_GRANTS = {};

/** Stage 12A — request setup (rows 21, 126) and delegation of approvals (row 128). */
export const STAGE_12A_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'request_setup',
        type: 'PAGE',
        label: 'Request setup',
        actions: {
          view: 'See the request types and approval steps',
          manage: "Change request types and approval steps; manage everyone's delegations",
        },
      },
      {
        code: 'approval_delegations',
        type: 'PAGE',
        label: 'Approval delegation',
        actions: {
          manage_own: 'Let someone else decide my approvals for a period',
        },
      },
    ],
  },
];

export const STAGE_12A_ROLE_GRANTS = {
  MANAGER: ['approval_delegations.manage_own'],
};

/** Stage 12B — requests and approvals (rows 122–125, 129, 135). */
export const STAGE_12B_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'hr_requests',
        type: 'PAGE',
        label: 'HR requests',
        actions: {
          submit_own:
            'Make my own requests (regularization, shift change, overtime, compensatory off…) and follow them',
          approve: 'Decide the requests waiting for me as an approver (or for someone who delegated to me)',
          view_all: 'See the requests of people in scope',
        },
      },
    ],
  },
];

export const STAGE_12B_ROLE_GRANTS = {
  MANAGER: ['hr_requests.submit_own', 'hr_requests.approve'],
  EMPLOYEE: ['hr_requests.submit_own'],
};

/** Stage 13B — operational alerts (row 191). */
export const STAGE_13B_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'alerts',
        type: 'PAGE',
        label: 'Operational alerts',
        actions: {
          view: 'See the open and closed alerts of the entities I may open, and acknowledge them',
          configure: 'Change the alert thresholds and run the checks now',
        },
      },
    ],
  },
];

export const STAGE_13B_ROLE_GRANTS = {};

export const STAGE_10G_ROLE_GRANTS = {
  MANAGER: ['payroll_queries.raise_own'],
  EMPLOYEE: ['payroll_queries.raise_own'],
};

export const STAGE_7D_ROLE_GRANTS = {
  MANAGER: ['attendance.view_own', 'attendance.view_team'],
  EMPLOYEE: ['attendance.view_own'],
};

/**
 * Module groups an employee can have on or off (spreadsheet row 3: Tasks only, HRMS only, or both). The permissions
 * of these permission modules are dropped when the group is off, so the API refuses them as well as the menu hiding
 * them. Admins always keep both groups, so nobody can lock the company out.
 */
export const MODULE_GROUPS = {
  tasks: ['projects', 'tasks', 'daily_reports'],
  hrms: ['hrms'],
};

/**
 * Which permissions the permission matrix may turn on for each non-Admin role
 * (docs/architecture/roles-and-access.md: the defaults plus the ones marked "G" = can be granted).
 * Everything else is Admin-only, so nobody can be given power over security settings by accident.
 */
export const GRANTABLE = {
  MANAGER: [
    ...STAGE_2_ROLE_GRANTS.MANAGER,
    'employees.create',
    'employees.update',
    'employees.change_manager',
    'employees.set_report_policy',
    ...STAGE_3A_ROLE_GRANTS.MANAGER,
    'projects.create', // D-4: off by default, Admin may grant it
    ...STAGE_3B_ROLE_GRANTS.MANAGER,
    ...STAGE_3C_ROLE_GRANTS.MANAGER,
    ...STAGE_4A_ROLE_GRANTS.MANAGER,
    'daily_reports.manage_exceptions', // G: own team only
    ...STAGE_4B_ROLE_GRANTS.MANAGER,
    ...STAGE_4C_ROLE_GRANTS.MANAGER,
    ...STAGE_5A_ROLE_GRANTS.MANAGER,
    ...STAGE_6_ROLE_GRANTS.MANAGER,
    ...STAGE_7A_ROLE_GRANTS.MANAGER,
    'entities.view', // G: lets a Manager read the entity list
    ...STAGE_7B_ROLE_GRANTS.MANAGER,
    'shift_assignments.manage', // G: own team only
    'attendance_policies.view', // G
    ...STAGE_7D_ROLE_GRANTS.MANAGER,
    ...STAGE_7F_ROLE_GRANTS.MANAGER,
    ...STAGE_8A_ROLE_GRANTS.MANAGER,
    'leave_setup.view', // G
    ...STAGE_8C_ROLE_GRANTS.MANAGER,
    'payroll_setup.view', // G (decision 4: payroll stays Admin-only unless granted)
    'payroll_setup.manage', // G
    'salaries.view', // G
    'salaries.manage', // G
    'salaries.approve', // G
    'payroll_runs.view', // G
    'payroll_runs.process', // G
    'payroll_entries.view', // G
    'payroll_entries.manage', // G
    'payroll_entries.approve', // G
    'payroll_runs.approve', // G
    'payroll_runs.export', // G
    ...STAGE_10F_ROLE_GRANTS.MANAGER,
    'payslips.publish', // G
    'payroll_payments.manage', // G
    ...STAGE_10G_ROLE_GRANTS.MANAGER,
    'payroll_queries.respond', // G
    'payroll_payments.export_bank', // G
    'final_settlements.view', // G
    'final_settlements.manage', // G
    'final_settlements.approve', // G
    'org_masters.view', // G
    ...STAGE_11B_ROLE_GRANTS.MANAGER,
    'employee_hr.view', // G: people in scope
    ...STAGE_11C_ROLE_GRANTS.MANAGER,
    'employee_documents.view', // G: people in scope
    'entity_statutory.view', // G
    'group_overview.view', // G
    ...STAGE_12A_ROLE_GRANTS.MANAGER,
    'request_setup.view', // G
    ...STAGE_12B_ROLE_GRANTS.MANAGER,
    'hr_requests.view_all', // G: people in scope
    'alerts.view', // G
  ],
  EMPLOYEE: [
    ...STAGE_2_ROLE_GRANTS.EMPLOYEE,
    ...STAGE_3A_ROLE_GRANTS.EMPLOYEE,
    ...STAGE_3B_ROLE_GRANTS.EMPLOYEE,
    ...STAGE_3C_ROLE_GRANTS.EMPLOYEE,
    ...STAGE_4A_ROLE_GRANTS.EMPLOYEE,
    ...STAGE_4C_ROLE_GRANTS.EMPLOYEE,
    ...STAGE_5A_ROLE_GRANTS.EMPLOYEE,
    'reports.export', // G: off by default (D-75)
    ...STAGE_6_ROLE_GRANTS.EMPLOYEE,
    ...STAGE_7A_ROLE_GRANTS.EMPLOYEE,
    ...STAGE_7B_ROLE_GRANTS.EMPLOYEE,
    ...STAGE_7D_ROLE_GRANTS.EMPLOYEE,
    ...STAGE_8A_ROLE_GRANTS.EMPLOYEE,
    ...STAGE_8C_ROLE_GRANTS.EMPLOYEE,
    ...STAGE_10F_ROLE_GRANTS.EMPLOYEE,
    ...STAGE_10G_ROLE_GRANTS.EMPLOYEE,
    ...STAGE_11B_ROLE_GRANTS.EMPLOYEE,
    ...STAGE_11C_ROLE_GRANTS.EMPLOYEE,
    ...STAGE_12B_ROLE_GRANTS.EMPLOYEE,
  ],
};

/** Admin permissions that can never be removed, so the permission matrix cannot lock everyone out (risk R-04). */
export const PROTECTED_ADMIN_PERMISSIONS = ['access.view', 'access.configure', 'users.change_role'];

/** All permission keys defined by a list of modules. */
export function permissionKeys(modules) {
  return modules.flatMap((module) =>
    module.resources.flatMap((resource) => Object.keys(resource.actions).map((action) => `${resource.code}.${action}`)),
  );
}

/** Stage 15A (row 186) — two rights split out of broader ones. Whoever had the old one keeps the new one. */
export const STAGE_15A_MODULES = [
  {
    code: 'hrms',
    title: 'HRMS',
    sortOrder: 60,
    resources: [
      {
        code: 'attendance_months',
        type: 'ACTION',
        label: 'Attendance month approval',
        actions: { reopen: 'Reopen an approved or locked attendance month (with a reason)' },
      },
      {
        code: 'biometric',
        type: 'PAGE',
        label: 'Biometric devices',
        actions: { view_raw: 'See raw biometric punches (the original device records) and reprocess them' },
      },
    ],
  },
];

/** Every permission module defined so far (used to work out the HRMS staff roles and what may be granted to them). */
export const ALL_MODULES = [
  ...STAGE_2_MODULES,
  ...STAGE_3A_MODULES,
  ...STAGE_3B_MODULES,
  ...STAGE_3C_MODULES,
  ...STAGE_4A_MODULES,
  ...STAGE_4B_MODULES,
  ...STAGE_4C_MODULES,
  ...STAGE_4D_MODULES,
  ...STAGE_4E_MODULES,
  ...STAGE_5A_MODULES,
  ...STAGE_5D_MODULES,
  ...STAGE_6_MODULES,
  ...STAGE_7A_MODULES,
  ...STAGE_7B_MODULES,
  ...STAGE_7C_MODULES,
  ...STAGE_7D_MODULES,
  ...STAGE_7E_MODULES,
  ...STAGE_7F_MODULES,
  ...STAGE_8A_MODULES,
  ...STAGE_8C_MODULES,
  ...STAGE_9A_MODULES,
  ...STAGE_10A_MODULES,
  ...STAGE_10C_MODULES,
  ...STAGE_10D_MODULES,
  ...STAGE_10E_MODULES,
  ...STAGE_10F_MODULES,
  ...STAGE_10G_MODULES,
  ...STAGE_11A_MODULES,
  ...STAGE_11B_MODULES,
  ...STAGE_11C_MODULES,
  ...STAGE_11D_MODULES,
  ...STAGE_12A_MODULES,
  ...STAGE_12B_MODULES,
  ...STAGE_13B_MODULES,
  ...STAGE_15A_MODULES,
];

/** Roles whose HRMS is always on (they cannot be locked out of it): Admins and the HRMS staff roles. */
export const HRMS_ALWAYS_ON_ROLES = ['ADMIN', 'HR_ADMIN', 'PAYROLL_ADMIN'];
export const HRMS_STAFF_ROLES = ['HR_ADMIN', 'PAYROLL_ADMIN'];

/** Modules the HRMS staff roles never get: with company-wide data they would otherwise see everyone's work. */
const NOT_FOR_HRMS_STAFF = ['projects', 'tasks', 'daily_reports', 'reports', 'work_calendar', 'work_schedule'];

/**
 * What each HRMS staff role gets on top of an employee's own HRMS rights (row 184): per resource, '*' (every
 * action) or the list of actions. Security and system settings (access, users, settings, system, audit, email)
 * are never included.
 */
export const HRMS_STAFF_GRANTS = {
  HR_ADMIN: {
    entities: '*',
    module_access: '*',
    employees: '*',
    org_masters: '*',
    employee_hr: '*',
    employee_documents: '*',
    shifts: '*',
    shift_assignments: '*',
    holidays: '*',
    attendance: '*',
    attendance_policies: '*',
    attendance_months: '*',
    attendance_imports: '*',
    attendance_reports: '*',
    leave_setup: '*',
    leave_balances: '*',
    leave_requests: '*',
    hr_requests: '*',
    request_setup: '*',
    approval_delegations: '*',
    alerts: ['view'],
    group_overview: '*',
    entity_statutory: ['view'],
    biometric: ['view', 'view_raw'],
  },
  PAYROLL_ADMIN: {
    entities: ['view'],
    employees: ['view'],
    employee_hr: ['view'],
    attendance: ['view_team'],
    attendance_reports: '*',
    leave_balances: ['view_team'],
    leave_requests: ['view_team'],
    payroll_setup: '*',
    salaries: '*',
    payroll_runs: '*',
    payroll_entries: '*',
    payslips: '*',
    payroll_payments: '*',
    payroll_queries: '*',
    final_settlements: '*',
    entity_statutory: '*',
    alerts: ['view'],
    group_overview: '*',
  },
};

/**
 * The permission keys of an HRMS staff role: an employee's own rights (minus the work modules) plus its HRMS grants.
 * @param {'HR_ADMIN'|'PAYROLL_ADMIN'} roleCode @param {string[]} allKeys @param {string[]} employeeKeys
 */
export function hrmsStaffKeys(roleCode, allKeys, employeeKeys) {
  const spec = HRMS_STAFF_GRANTS[roleCode];
  const resourceOf = (key) => key.split('.')[0];
  const own = employeeKeys.filter((key) => !NOT_FOR_HRMS_STAFF.includes(resourceOf(key)));
  const granted = allKeys.filter((key) => {
    const [resource, action] = key.split('.');
    const rule = spec[resource];
    return rule === '*' || (Array.isArray(rule) && rule.includes(action));
  });
  return [...new Set([...own, ...granted])];
}

// The permission matrix may change any HRMS key for the staff roles (never security or system ones).
const HRMS_STAFF_EDITABLE = permissionKeys(ALL_MODULES).filter((key) => {
  const resource = key.split('.')[0];
  return Object.keys(HRMS_STAFF_GRANTS.HR_ADMIN)
    .concat(Object.keys(HRMS_STAFF_GRANTS.PAYROLL_ADMIN), ['hrms', 'profile', 'sessions', 'notifications'])
    .includes(resource);
});
GRANTABLE.HR_ADMIN = HRMS_STAFF_EDITABLE;
GRANTABLE.PAYROLL_ADMIN = HRMS_STAFF_EDITABLE;
