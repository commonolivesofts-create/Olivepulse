/** Form state for a daily report (D-48), shared by the author's editor and the Admin correction page. */

export const MAX_ENTRIES = 50;

export const emptyEntry = () => ({
  workType: 'TASK',
  taskId: '',
  taskLabel: '',
  projectId: '',
  description: '',
  minutesSpent: '',
  progressNote: '',
});

/** Form state from a saved report (or an empty form with one entry). */
export function formFrom(report) {
  if (!report) {
    return {
      summary: '',
      blockers: '',
      nextPlan: '',
      noWork: false,
      noWorkReason: '',
      entries: [emptyEntry()],
      changeReason: '',
    };
  }
  return {
    summary: report.summary ?? '',
    blockers: report.blockers ?? '',
    nextPlan: report.nextPlan ?? '',
    noWork: report.noWork,
    noWorkReason: report.noWorkReason ?? '',
    entries: report.entries.map((e) => ({
      workType: e.workType,
      taskId: e.task ? String(e.task.id) : '',
      // Shown if the task is no longer in the short list of tasks to choose from.
      taskLabel: e.task ? `${e.task.taskNo} · ${e.task.title}` : '',
      projectId: e.project ? String(e.project.id) : '',
      description: e.description ?? '',
      minutesSpent: e.minutesSpent ?? '',
      progressNote: e.progressNote ?? '',
    })),
    changeReason: '',
  };
}

/** Form state → the API's report content (without the version and the reason). */
export function contentFrom(form) {
  return {
    summary: form.summary,
    blockers: form.blockers,
    nextPlan: form.nextPlan,
    noWork: form.noWork,
    noWorkReason: form.noWork ? form.noWorkReason : null,
    entries: form.noWork
      ? []
      : form.entries.map((e) => ({
          workType: e.workType,
          taskId: e.workType === 'TASK' && e.taskId ? Number(e.taskId) : null,
          projectId: e.workType !== 'TASK' && e.projectId ? Number(e.projectId) : null,
          description: e.description,
          minutesSpent: String(e.minutesSpent).trim() === '' ? null : Number(e.minutesSpent),
          progressNote: e.progressNote,
        })),
  };
}
