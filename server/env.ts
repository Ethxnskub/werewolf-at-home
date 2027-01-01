import fs from 'node:fs';

// Settings for a server on one's own computer, kept in a file that git leaves alone. On Vercel
// they belong to the project. What is set already wins, and the tests want no file at all.

const file = process.env.ENV_FILE ?? '.env';
if (file && fs.existsSync(file)) process.loadEnvFile(file);
