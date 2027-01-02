import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test as base, type LaunchOptions, type Page } from '@playwright/test';
import { MODERATOR_PASSWORD } from '../moderatorPassword';

// Voice chat through LiveKit's own server and two browsers with a pretend microphone. Nothing
// else notices when the two no longer understand each other. It needs the program, so it only
// runs when LIVEKIT_SERVER says where that is (see Testing in the README).

const program = process.env.LIVEKIT_SERVER;
const port = 3900;
const site = `http://127.0.0.1:${port}`;
const keys = { LIVEKIT_URL: `ws://127.0.0.1:${port + 1}`, LIVEKIT_API_KEY: 'testkey', LIVEKIT_API_SECRET: 'only-for-the-tests-of-voice-chat' };
const started: ChildProcess[] = [];

const test = base.extend<object, { launchOptions: LaunchOptions }>({
  launchOptions: [
    async ({ launchOptions }, use) =>
      use({ ...launchOptions, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] }),
    { scope: 'worker' }
  ]
});

test.skip(!program, 'LIVEKIT_SERVER is not set');

test.beforeAll(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moonlit-voice-'));
  const config = { port: port + 1, bind_addresses: ['127.0.0.1'], rtc: { tcp_port: port + 2, udp_port: port + 3, node_ip: '127.0.0.1', enable_loopback_candidate: true }, keys: { [keys.LIVEKIT_API_KEY]: keys.LIVEKIT_API_SECRET } };
  started.push(spawn(program!, ['--config-body', JSON.stringify(config)], { stdio: 'ignore' }));
  const env = { ...process.env, ...keys, ENV_FILE: '', MODERATOR_PASSWORD, NODE_ENV: 'production', PORT: String(port), DATA_DIR: dir };
  started.push(spawn(process.execPath, ['dist-server/server/index.js'], { env, stdio: 'ignore' }));
  for (const url of [`${site}/api/health`, `http://127.0.0.1:${port + 1}`]) {
    await expect.poll(() => fetch(url).then(({ status }) => status, () => 0), { timeout: 20_000 }).toBe(200);
  }
});

test.afterAll(() => started.forEach((server) => server.kill()));

const call = async <T>(url: string, body: unknown, headers = {}) =>
  (await (await fetch(`${site}/api${url}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })).json()) as T;

/** How loud the others are, as this browser receives them. */
const loudness = (page: Page) =>
  page.evaluate(async () => {
    const audio = [...document.querySelectorAll('audio')].find((element) => element.srcObject);
    if (!audio) return 0;
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    context.createMediaStreamSource(audio.srcObject as MediaStream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    let loudest = 0;
    for (let look = 0; look < 15; look += 1) {
      await new Promise((resolve) => setTimeout(resolve, 80));
      analyser.getFloatTimeDomainData(samples);
      loudest = Math.max(loudest, ...samples.map(Math.abs));
    }
    await context.close();
    return loudest;
  });

test('two players hear each other, and only when the game lets them', async ({ browser }) => {
  const host = { 'x-moderator-session': (await call<{ token: string }>('/moderator/auth', { password: MODERATOR_PASSWORD })).token };
  const { code } = await call<{ code: string }>('/rooms', {}, host);
  const moderate = (event: string, payload = {}) => call<{ view: { phase: string } }>(`/rooms/${code}/action`, { event, payload }, host);
  await moderate('voice.toggle', { on: true });
  const pages: Page[] = [];
  for (const name of ['Ada', 'Ben', 'Cora', 'Dex', 'Eve']) {
    const seat = await call(`/rooms/${code}/join`, { name });
    if (pages.length === 2) continue;
    const page = await (await browser.newContext({ permissions: ['microphone'] })).newPage();
    await page.addInitScript(([key, value]) => localStorage.setItem(key!, value!), [`moonlit.player.${code}`, JSON.stringify(seat)]);
    await page.goto(`${site}/join/${code}`);
    await page.getByRole('button', { name: 'Join voice' }).click();
    pages.push(page);
  }
  for (const page of pages) await expect(page.getByText('Everyone can hear you.')).toBeVisible({ timeout: 15_000 });
  for (const page of pages) await expect.poll(() => loudness(page), { timeout: 15_000 }).toBeGreaterThan(0.05);

  await moderate('game.start', { roleCounts: { werewolf: 1, villager: 4 } });
  let { phase } = (await moderate('game.beginNight')).view;
  for (const page of pages) await expect(page.getByText('Only the moderator can talk at night.')).toBeVisible({ timeout: 10_000 });
  while (phase === 'NIGHT') ({ phase } = (await moderate('night.next')).view);
  await moderate('night.confirm');
  for (const page of pages) await expect(page.getByText('Everyone can hear you.')).toBeVisible({ timeout: 15_000 });
  for (const page of pages) await page.context().close();
});
