import { defineConfig } from '@playwright/test';
import { MODERATOR_PASSWORD } from './tests/moderatorPassword';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:3100',
    trace: 'retain-on-failure'
  },
  webServer: {
    command: 'npm run build && NODE_ENV=production PORT=3100 npm start',
    // Without the .env file, which may lead to the real database.
    env: { ENV_FILE: '', MODERATOR_PASSWORD },
    url: 'http://127.0.0.1:3100',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000
  }
});
