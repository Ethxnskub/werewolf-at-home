import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { openMailbox } from '../mailbox';
import { phone } from './table';

// Accounts are only on where the server can send mail, so these tests bring a server
// and a mailbox of their own. All the others play without accounts.

let site = '';
let server: ChildProcess;
let mail: Awaited<ReturnType<typeof openMailbox>>;
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'moonlit-accounts-'));

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });

test.beforeAll(async () => {
  mail = await openMailbox();
  const port = await freePort();
  site = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['dist-server/server/index.js'], {
    env: { ...process.env, NODE_ENV: 'production', PORT: String(port), DATA_DIR: data, MAIL_USER: 'village@gmail.com', MAIL_PASSWORD: 'x', MAIL_HOST: '127.0.0.1', MAIL_PORT: String(mail.port) },
    stdio: 'ignore',
  });
  await expect.poll(() => fetch(`${site}/api/health`).then((answer) => answer.status, () => 0), { timeout: 20_000 }).toBe(200);
});

test.afterAll(() => {
  server.kill();
  mail.close();
});

async function openJoin(browser: Browser, rest = ''): Promise<Page> {
  const page = await (await browser.newContext({ ...phone, baseURL: site })).newPage();
  await page.goto(`/join${rest}`);
  return page;
}

async function signUp(page: Page, username: string, email: string): Promise<void> {
  await page.getByRole('tab', { name: 'Register' }).click();
  await page.getByLabel('Gmail').fill(email);
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill('correct horse');
  await page.getByRole('button', { name: 'Send me a code' }).click();
  await expect(page.getByText(`We sent 6 digits to ${email}.`)).toBeVisible();
  await page.getByLabel('Code from the email').fill(mail.last(email)!.code!);
  await page.getByRole('button', { name: 'Create my account' }).click();
}

const post = async <T>(url: string, body: unknown, headers = {}) =>
  (await (await fetch(`${site}/api${url}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })).json()) as T;

test('someone signs up with a code, plays as Nick (username), and finds their seat on another phone', async ({ browser }) => {
  const host = { 'x-moderator-session': (await post<{ token: string }>('/moderator/auth', { password: 'ModeratorNut' })).token };
  const { code } = await post<{ code: string }>('/rooms', {}, host);
  const page = await openJoin(browser, `/${code}`);
  await expect(page.getByRole('heading', { name: 'Log in to play' })).toBeVisible();
  await expect(page.getByLabel('Your nickname')).toHaveCount(0);

  await page.getByRole('tab', { name: 'Register' }).click();
  await page.getByLabel('Gmail').fill('ada@yahoo.com');
  await page.getByLabel('Username').fill('ada_99');
  await page.getByLabel('Password', { exact: true }).fill('correct horse');
  await page.getByRole('button', { name: 'Send me a code' }).click();
  await expect(page.getByText('Enter a Gmail address')).toBeVisible();
  await signUp(page, 'ada_99', 'ada@gmail.com');

  // The code of the room was kept, and the nickname is still theirs to choose.
  await expect(page.getByText('Logged in as ada_99')).toBeVisible();
  await expect(page.getByLabel('Room code')).toHaveValue(code);
  await page.getByLabel('Your nickname').fill('Ada');
  await page.getByRole('button', { name: 'Enter the village' }).click();
  await expect(page.getByText('Ada (ada_99)')).toBeVisible();

  const other = await openJoin(browser, `/${code}`);
  await other.getByLabel('Username or Gmail').fill('ada@gmail.com');
  await other.getByLabel('Password', { exact: true }).fill('wrong horse');
  await other.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(other.getByText('That does not match any account.')).toBeVisible();
  await other.getByLabel('Password', { exact: true }).fill('correct horse');
  await other.getByRole('button', { name: 'Log in', exact: true }).click();
  await other.getByLabel('Your nickname').fill('Ada');
  await other.getByRole('button', { name: 'Enter the village' }).click();
  await expect(other.getByText('Ada (ada_99)')).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('another phone', { timeout: 10_000 });
  for (const each of [page, other]) await each.context().close();
});

test('a forgotten password is replaced with a code, and logging out leaves nothing behind', async ({ browser }) => {
  const page = await openJoin(browser);
  await signUp(page, 'ben', 'ben@gmail.com');
  await page.getByRole('button', { name: 'Account', exact: true }).click();
  await page.getByRole('dialog', { name: 'ben' }).getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('heading', { name: 'Log in to play' })).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => /account|player/.test(key)))).toEqual([]);

  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await page.getByLabel('Gmail').fill('ben@gmail.com');
  await page.getByRole('button', { name: 'Send me a code' }).click();
  // A letter went to this mailbox a moment ago.
  await expect(page.getByText('We just sent a code.')).toBeVisible();
  await page.reload();
  await page.getByLabel('Username or Gmail').fill('ben');
  await page.getByLabel('Password', { exact: true }).fill('correct horse');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Logged in as ben')).toBeVisible();
  await page.getByRole('button', { name: 'Account', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'ben' });
  await dialog.getByRole('button', { name: 'Delete my account' }).click();
  await dialog.getByLabel('Your password').fill('correct horse');
  await dialog.getByRole('button', { name: 'Delete for good' }).click();
  await expect(page.getByRole('heading', { name: 'Log in to play' })).toBeVisible();
  await page.context().close();
});
