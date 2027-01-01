import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll } from 'vitest';
import { MODERATOR_PASSWORD } from './moderatorPassword';

// Runs before a test file loads the server, so files running at once never share a database.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moonlit-village-test-'));
process.env.DATA_DIR = dir;
// Nor the settings of whoever runs them: an .env file may lead to the real database.
process.env.ENV_FILE = '';
process.env.MODERATOR_PASSWORD = MODERATOR_PASSWORD;
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
