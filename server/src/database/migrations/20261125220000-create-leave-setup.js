/**
 * Stage 8A — leave setup (blueprint tables 53–55, approved 2026-11-25):
 *   leave_types           leave categories per entity
 *   leave_policies        effective-dated entitlement rules per entity, or for one employee (override)
 *   leave_ledger_entries  every credit and debit; a balance is the sum, never a stored number (rows 115, 116)
 */
const TABLE_OPTIONS = { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  const q = (sql) => queryInterface.sequelize.query(sql);
  const now = () => ({
    type: Sequelize.DATE(3),
    allowNull: false,
    defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
  });
  const id = () => ({ type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true });
  const fk = (table, allowNull = false) => ({
    type: Sequelize.BIGINT.UNSIGNED,
    allowNull,
    references: { model: table, key: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  });
  const days = (allowNull = true) => ({ type: Sequelize.DECIMAL(5, 2), allowNull });

  await queryInterface.createTable(
    'leave_types',
    {
      id: id(),
      entity_id: fk('entities'),
      code: { type: Sequelize.STRING(20), allowNull: false },
      name: { type: Sequelize.STRING(100), allowNull: false },
      is_paid: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      allows_half_day: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      // true = weekly offs and holidays inside a leave count as leave days too.
      counts_non_working_days: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      allow_negative_balance: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('leave_types', {
    type: 'unique',
    fields: ['entity_id', 'code'],
    name: 'uq_leave_types_entity_code',
  });
  await q("ALTER TABLE leave_types ADD CONSTRAINT chk_leave_types_status CHECK (status IN ('ACTIVE', 'INACTIVE'))");

  await queryInterface.createTable(
    'leave_policies',
    {
      id: id(),
      entity_id: fk('entities'),
      leave_type_id: fk('leave_types'),
      employee_id: fk('employees', true),
      entitlement_days: days(false),
      accrual_cycle: { type: Sequelize.STRING(10), allowNull: false, defaultValue: 'YEARLY' },
      max_balance: days(),
      // NULL = everything carries forward; 0 = nothing does.
      carry_forward_max: days(),
      // NULL = as the leave type says (row 112).
      is_paid_override: { type: Sequelize.BOOLEAN, allowNull: true },
      min_service_days: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: true },
      effective_from: { type: Sequelize.DATEONLY, allowNull: false },
      effective_to: { type: Sequelize.DATEONLY, allowNull: true },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
      created_by_user_id: fk('users', true),
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('leave_policies', ['leave_type_id', 'employee_id', 'effective_from'], {
    name: 'idx_leave_policies_scope',
  });
  await q(
    "ALTER TABLE leave_policies ADD CONSTRAINT chk_leave_policies_cycle CHECK (accrual_cycle IN ('YEARLY', 'MONTHLY', 'NONE'))",
  );
  await q(
    "ALTER TABLE leave_policies ADD CONSTRAINT chk_leave_policies_status CHECK (status IN ('ACTIVE', 'INACTIVE'))",
  );
  await q(
    'ALTER TABLE leave_policies ADD CONSTRAINT chk_leave_policies_dates CHECK (effective_to IS NULL OR effective_to >= effective_from)',
  );
  await q('ALTER TABLE leave_policies ADD CONSTRAINT chk_leave_policies_entitlement CHECK (entitlement_days >= 0)');

  await queryInterface.createTable(
    'leave_ledger_entries',
    {
      id: id(),
      employee_id: fk('employees'),
      entity_id: fk('entities'),
      leave_type_id: fk('leave_types'),
      entry_type: { type: Sequelize.STRING(20), allowNull: false },
      // Signed: credits positive, uses and expiries negative.
      units: { type: Sequelize.DECIMAL(6, 2), allowNull: false },
      // The leave year an entry belongs to is the year of this date.
      effective_date: { type: Sequelize.DATEONLY, allowNull: false },
      // Set for postings that must happen once per period (opening, accrual, carry-forward, expiry).
      period_key: { type: Sequelize.STRING(10), allowNull: true },
      // FK added with leave_requests in 8C.
      leave_request_id: { type: Sequelize.BIGINT.UNSIGNED, allowNull: true },
      reason: { type: Sequelize.STRING(500), allowNull: true },
      created_by_user_id: fk('users', true),
      created_at: now(),
    },
    TABLE_OPTIONS,
  );
  // NULL period keys never collide (manual adjustments, uses), so this only guards period postings.
  await queryInterface.addConstraint('leave_ledger_entries', {
    type: 'unique',
    fields: ['employee_id', 'leave_type_id', 'entry_type', 'period_key'],
    name: 'uq_leave_ledger_period_posting',
  });
  await queryInterface.addIndex('leave_ledger_entries', ['employee_id', 'leave_type_id', 'effective_date'], {
    name: 'idx_leave_ledger_balance',
  });
  await q(
    `ALTER TABLE leave_ledger_entries ADD CONSTRAINT chk_leave_ledger_type
     CHECK (entry_type IN ('OPENING', 'ACCRUAL', 'CARRY_FORWARD', 'EXPIRY', 'USE', 'REVERSAL', 'ADJUSTMENT'))`,
  );
  await q('ALTER TABLE leave_ledger_entries ADD CONSTRAINT chk_leave_ledger_units CHECK (units <> 0)');
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('leave_ledger_entries');
  await queryInterface.dropTable('leave_policies');
  await queryInterface.dropTable('leave_types');
}
