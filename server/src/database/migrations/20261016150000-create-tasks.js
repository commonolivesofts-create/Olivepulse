/**
 * Stage 3B: tasks, task_status_history and task_assignment_history (blueprint tables 16–18).
 * Unique keys use addConstraint (Sequelize ignores `unique: 'name'` inside createTable on MySQL/MariaDB).
 */
const TABLE_OPTIONS = { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };
const STATUSES = "('TODO', 'IN_PROGRESS', 'BLOCKED', 'IN_REVIEW', 'COMPLETED', 'CANCELLED')";

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  const fk = (table, allowNull = false) => ({
    type: Sequelize.BIGINT.UNSIGNED,
    allowNull,
    references: { model: table, key: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  });
  const now = () => ({
    type: Sequelize.DATE(3),
    allowNull: false,
    defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
  });
  const id = { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true };

  await queryInterface.createTable(
    'tasks',
    {
      id,
      task_no: { type: Sequelize.STRING(30), allowNull: false },
      project_id: fk('projects', true),
      title: { type: Sequelize.STRING(200), allowNull: false },
      description: { type: Sequelize.TEXT, allowNull: true },
      creator_user_id: fk('users'),
      assignee_employee_id: fk('employees'),
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'TODO' },
      priority: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'MEDIUM' },
      start_on: { type: Sequelize.DATEONLY, allowNull: true },
      due_at: { type: Sequelize.DATE(3), allowNull: true },
      estimated_minutes: { type: Sequelize.INTEGER.UNSIGNED, allowNull: true },
      completed_at: { type: Sequelize.DATE(3), allowNull: true },
      row_version: { type: Sequelize.INTEGER.UNSIGNED, allowNull: false, defaultValue: 1 },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('tasks', { type: 'unique', fields: ['task_no'], name: 'uq_tasks_task_no' });
  await queryInterface.sequelize.query(
    `ALTER TABLE tasks ADD CONSTRAINT chk_tasks_status CHECK (status IN ${STATUSES})`,
  );
  await queryInterface.sequelize.query(
    "ALTER TABLE tasks ADD CONSTRAINT chk_tasks_priority CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL'))",
  );
  await queryInterface.sequelize.query(
    'ALTER TABLE tasks ADD CONSTRAINT chk_tasks_estimate CHECK (estimated_minutes IS NULL OR estimated_minutes <= 100000)',
  );
  // Indexes from blueprint Section 9.3: My/Team tasks, project views, "created by".
  await queryInterface.addIndex('tasks', ['assignee_employee_id', 'status', 'due_at'], {
    name: 'ix_tasks_assignee_status_due',
  });
  await queryInterface.addIndex('tasks', ['project_id', 'status'], { name: 'ix_tasks_project_status' });
  await queryInterface.addIndex('tasks', ['creator_user_id', 'created_at'], { name: 'ix_tasks_creator_created' });

  // Immutable ledger of status moves (D-8).
  await queryInterface.createTable(
    'task_status_history',
    {
      id,
      task_id: fk('tasks'),
      from_status: { type: Sequelize.STRING(20), allowNull: false },
      to_status: { type: Sequelize.STRING(20), allowNull: false },
      changed_by_user_id: fk('users'),
      reason: { type: Sequelize.STRING(1000), allowNull: true },
      changed_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.sequelize.query(
    `ALTER TABLE task_status_history ADD CONSTRAINT chk_task_status_history_from CHECK (from_status IN ${STATUSES})`,
  );
  await queryInterface.sequelize.query(
    `ALTER TABLE task_status_history ADD CONSTRAINT chk_task_status_history_to CHECK (to_status IN ${STATUSES})`,
  );
  await queryInterface.addIndex('task_status_history', ['task_id', 'changed_at'], {
    name: 'ix_task_status_history_task',
  });

  // First assignment (from = NULL) and every reassignment.
  await queryInterface.createTable(
    'task_assignment_history',
    {
      id,
      task_id: fk('tasks'),
      from_employee_id: fk('employees', true),
      to_employee_id: fk('employees'),
      actor_user_id: fk('users'),
      changed_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('task_assignment_history', ['task_id', 'changed_at'], {
    name: 'ix_task_assignment_history_task',
  });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('task_assignment_history');
  await queryInterface.dropTable('task_status_history');
  await queryInterface.dropTable('tasks');
}
