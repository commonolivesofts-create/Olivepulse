/**
 * Approval for tasks created by Employees (decisions D-119 … D-131):
 *   tasks.approver_employee_id — the person chosen in "Assigned by" (NULL = no approval needed);
 *   tasks.approved_at, tasks.approved_by_user_id — when and by whom it was approved (the approver or an Admin);
 *   the statuses PENDING_APPROVAL ("Waiting for approval") and REJECTED in the status checks of tasks and
 *   task_status_history (the reason for a rejection is the reason of that history row).
 * DROP CONSTRAINT works on MariaDB 10.4 and MySQL 8.0.19+ alike.
 */
const OLD = "('TODO', 'IN_PROGRESS', 'BLOCKED', 'IN_REVIEW', 'COMPLETED', 'CANCELLED')";
const NEW = "('TODO', 'IN_PROGRESS', 'BLOCKED', 'IN_REVIEW', 'COMPLETED', 'CANCELLED', 'PENDING_APPROVAL', 'REJECTED')";
const CHECKS = [
  ['tasks', 'chk_tasks_status', 'status'],
  ['task_status_history', 'chk_task_status_history_from', 'from_status'],
  ['task_status_history', 'chk_task_status_history_to', 'to_status'],
];

async function replaceChecks(queryInterface, statuses) {
  for (const [table, name, column] of CHECKS) {
    await queryInterface.sequelize.query(`ALTER TABLE ${table} DROP CONSTRAINT ${name}`);
    await queryInterface.sequelize.query(
      `ALTER TABLE ${table} ADD CONSTRAINT ${name} CHECK (${column} IN ${statuses})`,
    );
  }
}

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  const fk = (table) => ({
    type: Sequelize.BIGINT.UNSIGNED,
    allowNull: true,
    references: { model: table, key: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  });
  await queryInterface.addColumn('tasks', 'approver_employee_id', fk('employees'));
  await queryInterface.addColumn('tasks', 'approved_at', { type: Sequelize.DATE(3), allowNull: true });
  await queryInterface.addColumn('tasks', 'approved_by_user_id', fk('users'));
  // "Waiting for your approval": the approver's waiting tasks.
  await queryInterface.addIndex('tasks', ['approver_employee_id', 'status'], { name: 'ix_tasks_approver_status' });
  await replaceChecks(queryInterface, NEW);
}

/**
 * Undo. Refuses (the status check fails) while tasks are waiting for approval or rejected: decide what to do with
 * them first — nothing is changed or deleted automatically.
 * @param {import('sequelize').QueryInterface} queryInterface
 */
export async function down(queryInterface) {
  await replaceChecks(queryInterface, OLD);
  // removeColumn also drops each column's foreign key. The index goes last: the database uses it for the approver's
  // foreign key (so not before), and removing that column leaves it on `status` alone (so it must still go).
  await queryInterface.removeColumn('tasks', 'approved_by_user_id');
  await queryInterface.removeColumn('tasks', 'approved_at');
  await queryInterface.removeColumn('tasks', 'approver_employee_id');
  await queryInterface.removeIndex('tasks', 'ix_tasks_approver_status');
}
