import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll } from 'vitest';

// Runs before a test file loads the server, so files running at once never share a database.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moonlit-village-test-'));
process.env.DATA_DIR = dir;
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
