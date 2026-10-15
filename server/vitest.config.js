import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    // Safe values so tests run without a server/.env file. Tests never touch a real database.
    env: {
      NODE_ENV: 'test',
      DB_HOST: '127.0.0.1',
      DB_NAME: 'olivepulse_test',
      DB_USER: 'test',
    },
  },
});
