/**
 * The demo company's work, made through the app itself (signed in as the demo people), so every task has its real
 * history, comments and notifications: two projects and about fifteen tasks in every state.
 */
import { api, openPage, signIn, workerOnce } from './lib.mjs';

const at = (days, hour = 17) =>
  new Date(Date.now() + days * 86400000).toISOString().slice(0, 10) + `T${hour}:00:00.000Z`;
const day = (days) => at(days).slice(0, 10);

/** Moves a task through the workflow, one status at a time (with a reason where the app asks for one). */
async function move(page, task, steps) {
  let current = task;
  for (const step of steps) {
    const [toStatus, reason] = Array.isArray(step) ? step : [step];
    current = await api(page, 'POST', `/tasks/${current.id}/transition`, {
      toStatus,
      reason,
      rowVersion: current.rowVersion,
    });
  }
  return current;
}

export async function createDemoWork(browser, { people }) {
  const page = await openPage(browser);
  const tasks = {};

  // ---------- Amina (Admin) creates the projects; Bilal and Hina own them ----------
  await signIn(page, people.amina.email);
  const web = await api(page, 'POST', '/projects', {
    projectCode: 'WEB',
    name: 'Website relaunch',
    description: 'A new public website: product pages, pricing, careers and a newsletter sign-up.',
    ownerEmployeeId: people.bilal.employeeId,
    status: 'ACTIVE',
    priority: 'HIGH',
    plannedStartOn: day(-20),
    dueOn: day(25),
  });
  for (const key of ['zara', 'omar', 'daniel']) {
    await api(page, 'POST', `/projects/${web.id}/members`, { employeeId: people[key].employeeId });
  }
  const mobile = await api(page, 'POST', '/projects', {
    projectCode: 'MOB',
    name: 'Mobile app onboarding',
    description: 'The first screens a new user sees in the mobile app.',
    ownerEmployeeId: people.hina.employeeId,
    status: 'ACTIVE',
    priority: 'MEDIUM',
    plannedStartOn: day(-10),
    dueOn: day(40),
  });
  for (const key of ['mei', 'sofia', 'zara']) {
    await api(page, 'POST', `/projects/${mobile.id}/members`, { employeeId: people[key].employeeId });
  }

  // ---------- Bilal (Engineering Manager): his team's tasks ----------
  await signIn(page, people.bilal.email);
  const create = (key, title, fields) =>
    api(page, 'POST', '/tasks', {
      title,
      assigneeEmployeeId: people[key].employeeId,
      startOn: day(-5),
      ...fields,
    });
  tasks.pricing = await create('zara', 'Build the new pricing page', {
    projectId: web.id,
    priority: 'HIGH',
    dueAt: at(3),
    estimatedMinutes: 960,
    description:
      'Build the pricing page from the approved design: three plans, a monthly / yearly switch and the questions section.',
  });
  tasks.contact = await create('zara', 'Fix the contact form validation', {
    projectId: web.id,
    priority: 'CRITICAL',
    dueAt: at(1),
    estimatedMinutes: 180,
    description: 'The form accepts an empty email address. Show a clear message and keep what the person typed.',
  });
  tasks.careers = await create('zara', 'Update the careers page layout', {
    projectId: web.id,
    priority: 'MEDIUM',
    dueAt: at(5),
    estimatedMinutes: 240,
  });
  tasks.newsletter = await create('zara', 'Connect the newsletter sign-up', {
    projectId: web.id,
    priority: 'MEDIUM',
    dueAt: at(8),
    estimatedMinutes: 300,
  });
  tasks.staging = await create('zara', 'Set up the staging website', {
    projectId: web.id,
    priority: 'LOW',
    dueAt: at(-6),
    estimatedMinutes: 120,
  });
  tasks.search = await create('omar', 'Speed up the search results', {
    projectId: web.id,
    priority: 'HIGH',
    dueAt: at(4),
  });
  tasks.signupApi = await create('omar', 'Add the newsletter sign-up service', {
    projectId: web.id,
    priority: 'MEDIUM',
    dueAt: at(2),
  });
  tasks.tests = await create('daniel', 'Write test cases for the pricing page', {
    projectId: web.id,
    priority: 'MEDIUM',
    dueAt: at(6),
  });
  tasks.phones = await create('daniel', 'Test the contact form on phones', {
    projectId: web.id,
    priority: 'HIGH',
    dueAt: at(-1),
  });
  await api(page, 'POST', `/tasks/${tasks.pricing.id}/comments`, {
    body: 'Please use the plan names from the marketing sheet — “Starter”, “Team” and “Business”.',
  });

  // ---------- Hina (Design Lead): tasks in her mobile app project ----------
  await signIn(page, people.hina.email);
  tasks.screens = await create('mei', 'Design the onboarding screens', {
    projectId: mobile.id,
    priority: 'HIGH',
    dueAt: at(2),
  });
  tasks.welcome = await create('sofia', 'Write the welcome texts', {
    projectId: mobile.id,
    priority: 'LOW',
    dueAt: at(7),
  });
  // Zara is in Bilal's team, so Hina cannot give her a task: the Admin does. Amina also gives Bilal one of his own.
  await signIn(page, people.amina.email);
  tasks.launch = await create('bilal', 'Plan the website launch checklist', {
    projectId: web.id,
    priority: 'HIGH',
    dueAt: at(4),
    estimatedMinutes: 180,
  });
  tasks.onboarding = await create('zara', 'Build the onboarding screens', {
    projectId: mobile.id,
    priority: 'MEDIUM',
    dueAt: at(10),
    estimatedMinutes: 720,
  });

  // ---------- Zara: her own task (no project) and her work so far ----------
  await signIn(page, people.zara.email);
  // Her own task waits for Bilal, her manager, chosen in "Assigned by" (D-119); he approves it below.
  tasks.checklist = await create('zara', 'Review the accessibility checklist', {
    priority: 'LOW',
    dueAt: at(-2),
    approverEmployeeId: people.bilal.employeeId,
  });
  tasks.pricing = await move(page, tasks.pricing, ['IN_PROGRESS']);
  tasks.careers = await move(page, tasks.careers, ['IN_PROGRESS', 'IN_REVIEW']);
  tasks.newsletter = await move(page, tasks.newsletter, [
    'IN_PROGRESS',
    ['BLOCKED', 'Waiting for the email provider account from Omar.'],
  ]);
  tasks.staging = await move(page, tasks.staging, ['IN_PROGRESS', 'IN_REVIEW']);
  await api(page, 'POST', `/tasks/${tasks.pricing.id}/comments`, {
    body: 'Thanks! I have used those names. The yearly prices show the saving next to each plan.',
  });

  // ---------- The others' progress ----------
  await signIn(page, people.omar.email);
  tasks.search = await move(page, tasks.search, ['IN_PROGRESS']);
  await signIn(page, people.daniel.email);
  tasks.phones = await move(page, tasks.phones, ['IN_PROGRESS']);
  await signIn(page, people.mei.email);
  tasks.screens = await move(page, tasks.screens, ['IN_PROGRESS', 'IN_REVIEW']);
  // Bilal approves the staging website, and Zara's own task.
  await signIn(page, people.bilal.email);
  tasks.checklist = await api(page, 'POST', `/tasks/${tasks.checklist.id}/approve`, {
    rowVersion: tasks.checklist.rowVersion,
  });
  tasks.staging = await move(page, tasks.staging, ['COMPLETED']);

  await page.context().close();
  workerOnce(); // assignments and comments become notifications
  return { tasks, projects: { web, mobile } };
}
