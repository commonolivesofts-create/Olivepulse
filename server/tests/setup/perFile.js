import { afterAll } from 'vitest';
import { sequelize } from '../../src/database/index.js';

// Each test file gets its own database pool; close it so the test run can exit.
afterAll(async () => {
  await sequelize.close();
});
