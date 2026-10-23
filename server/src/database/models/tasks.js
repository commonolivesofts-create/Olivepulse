import { DataTypes, Model } from 'sequelize';

export const TASK_STATUSES = [
  'TODO',
  'IN_PROGRESS',
  'BLOCKED',
  'IN_REVIEW',
  'COMPLETED',
  'CANCELLED',
  // D-119: a task an Employee created waits for the person chosen in "Assigned by"; it may be rejected (D-124).
  'PENDING_APPROVAL',
  'REJECTED',
];
/**
 * Completed, cancelled and rejected tasks are closed: read-only except for reopening, restoring or sending a
 * rejected one again (decisions D-32, D-124).
 */
export const CLOSED_STATUSES = ['COMPLETED', 'CANCELLED', 'REJECTED'];
/**
 * Not active work: closed, or still waiting for approval. Such tasks are never overdue or due soon, get no reminders,
 * are not on the board or in the daily update (D-122). A waiting task is still "open" in its creator's list.
 */
export const INACTIVE_STATUSES = [...CLOSED_STATUSES, 'PENDING_APPROVAL'];
/** Left out of every report and dashboard number (D-125): an approved task counts from its approval. */
export const UNREPORTED_STATUSES = ['PENDING_APPROVAL', 'REJECTED'];
export const MAX_ESTIMATED_MINUTES = 100000;
/** system_settings key of "Tasks created by Employees need approval" (D-129), on by default. */
export const TASK_APPROVAL_SETTING = 'tasks.employee_tasks_need_approval';
/** At most this many people in one "New task" (D-115): one copy each. */
export const MAX_ASSIGNEES = 25;

export class Task extends Model {}
export class TaskStatusHistory extends Model {}
export class TaskAssignmentHistory extends Model {}
export class TaskComment extends Model {}

export const MAX_COMMENT_LENGTH = 5000;

/** @param {import('sequelize').Sequelize} sequelize */
export function initTaskModels(sequelize) {
  const id = { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true };

  Task.init(
    {
      id,
      taskNo: { type: DataTypes.STRING(30), allowNull: false },
      projectId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      title: { type: DataTypes.STRING(200), allowNull: false },
      description: { type: DataTypes.TEXT, allowNull: true },
      creatorUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      assigneeEmployeeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'TODO' },
      priority: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'MEDIUM' },
      startOn: { type: DataTypes.DATEONLY, allowNull: true },
      dueAt: { type: DataTypes.DATE(3), allowNull: true },
      estimatedMinutes: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      completedAt: { type: DataTypes.DATE(3), allowNull: true },
      rowVersion: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 1 },
      // D-115: the first copy's id on every copy of a task given to several people; empty for one person.
      groupTaskId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      // D-119 … D-123: who was chosen in "Assigned by", and when and by whom the task was approved.
      approverEmployeeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      approvedAt: { type: DataTypes.DATE(3), allowNull: true },
      approvedByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    },
    { sequelize, tableName: 'tasks', modelName: 'Task' },
  );

  TaskStatusHistory.init(
    {
      id,
      taskId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      fromStatus: { type: DataTypes.STRING(20), allowNull: false },
      toStatus: { type: DataTypes.STRING(20), allowNull: false },
      changedByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      reason: { type: DataTypes.STRING(1000), allowNull: true },
      changedAt: { type: DataTypes.DATE(3), allowNull: false, defaultValue: DataTypes.NOW },
    },
    { sequelize, tableName: 'task_status_history', modelName: 'TaskStatusHistory', timestamps: false },
  );

  TaskAssignmentHistory.init(
    {
      id,
      taskId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      fromEmployeeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      toEmployeeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      actorUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      changedAt: { type: DataTypes.DATE(3), allowNull: false, defaultValue: DataTypes.NOW },
    },
    { sequelize, tableName: 'task_assignment_history', modelName: 'TaskAssignmentHistory', timestamps: false },
  );

  TaskComment.init(
    {
      id,
      taskId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      authorUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      body: { type: DataTypes.TEXT, allowNull: false },
      editedAt: { type: DataTypes.DATE(3), allowNull: true },
      deletedAt: { type: DataTypes.DATE(3), allowNull: true },
    },
    // created_at only (blueprint); deleted_at is handled by the service, not Sequelize's "paranoid" mode.
    { sequelize, tableName: 'task_comments', modelName: 'TaskComment', updatedAt: false },
  );
}
