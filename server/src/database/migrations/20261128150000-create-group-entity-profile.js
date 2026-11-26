/**
 * Stage 11D — group and entity profile (blueprint tables 101–103, approved 2026-11-26):
 *   group_profile              the one group both entities belong to (row 7)
 *   entity_statutory_profiles  registration and tax references per entity, private (row 9)
 *   entity_financial_years     the financial-year start month per entity, dated, never rewritten (row 10)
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
  const fk = (table, allowNull = false) => ({
    type: Sequelize.BIGINT.UNSIGNED,
    allowNull,
    references: { model: table, key: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  });
  const text = (n) => ({ type: Sequelize.STRING(n), allowNull: true });

  await queryInterface.createTable(
    'group_profile',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      code: { type: Sequelize.STRING(20), allowNull: false },
      name: { type: Sequelize.STRING(150), allowNull: false },
      address: text(500),
      email: text(254),
      phone: text(30),
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
      updated_by_user_id: fk('users', true),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await q("ALTER TABLE group_profile ADD CONSTRAINT chk_group_profile_status CHECK (status IN ('ACTIVE', 'INACTIVE'))");

  await queryInterface.createTable(
    'entity_statutory_profiles',
    {
      entity_id: { ...fk('entities'), primaryKey: true },
      legal_name: text(200),
      registered_address: text(500),
      jurisdiction: text(100),
      registration_no: text(50),
      pan: text(10),
      tan: text(10),
      gstin: text(15),
      pf_code: text(30),
      esi_code: text(30),
      pt_registration: text(30),
      updated_by_user_id: fk('users', true),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );

  await queryInterface.createTable(
    'entity_financial_years',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      entity_id: fk('entities'),
      start_month: { type: Sequelize.TINYINT.UNSIGNED, allowNull: false },
      effective_from: { type: Sequelize.DATEONLY, allowNull: false },
      created_by_user_id: fk('users', true),
      created_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('entity_financial_years', ['entity_id', 'effective_from'], {
    name: 'uq_entity_financial_years',
    unique: true,
  });
  await q(
    'ALTER TABLE entity_financial_years ADD CONSTRAINT chk_entity_financial_years_month CHECK (start_month BETWEEN 1 AND 12)',
  );
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('entity_financial_years');
  await queryInterface.dropTable('entity_statutory_profiles');
  await queryInterface.dropTable('group_profile');
}
