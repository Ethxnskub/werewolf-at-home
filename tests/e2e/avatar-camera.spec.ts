import { expect, test, type Page } from '@playwright/test';

const galaxy = {
  viewport: { width: 360, height: 780 },
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Mobile Safari/537.36',
};
test.use(galaxy);

/** A camera that sees red on its left and blue on its right, or one that fails the way phones do. */
async function giveCamera(page: Page, kind: 'works' | 'NotAllowedError' | 'NotReadableError' | 'none'): Promise<void> {
  await page.addInitScript((how) => {
    const tracks: MediaStreamTrack[] = [];
    Object.assign(window, { cameraTracks: tracks });
    const getUserMedia = async () => {
      if (how !== 'works') throw new DOMException('no', how);
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 640;
      const context = canvas.getContext('2d')!;
      setInterval(() => {
        context.fillStyle = '#f00';
        context.fillRect(0, 0, 240, 640);
        context.fillStyle = '#00f';
        context.fillRect(240, 0, 240, 640);
      }, 30);
      const stream = canvas.captureStream(30);
      tracks.push(...stream.getTracks());
      return stream;
    };
    Object.defineProperty(navigator, 'mediaDevices', { value: how === 'none' ? undefined : { getUserMedia }, configurable: true });
  }, kind);
}

/** One button asks where the picture comes from. */
async function openSource(page: Page, source: string): Promise<void> {
  await page.getByRole('button', { name: /^(Choose a|Change the) picture$/ }).click();
  await page.getByRole('dialog', { name: 'Your picture' }).getByRole('button', { name: source }).click();
}

const tracksLive = (page: Page) =>
  page.evaluate(() => (window as unknown as { cameraTracks: MediaStreamTrack[] }).cameraTracks.filter((track) => track.readyState === 'live').length);

/** The colours near both sides of the saved picture. */
const sides = (page: Page) =>
  page.locator('.avatar-face img').evaluate(async (image: HTMLImageElement) => {
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const colour = (x: number) => {
      const [red, , blue] = context.getImageData(x, 96, 1, 1).data;
      return red! > blue! ? 'red' : 'blue';
    };
    return { size: [image.naturalWidth, image.naturalHeight], left: colour(20), right: colour(170) };
  });

test('a player takes their picture with the camera, without leaving the page', async ({ page }) => {
  await giveCamera(page, 'works');
  await page.goto('/');
  await openSource(page, 'Take a photo');
  const shoot = page.getByRole('button', { name: 'Take the photo' });
  await expect(shoot).toBeEnabled();
  await shoot.click();
  await expect(page.getByRole('dialog')).toBeHidden();
  // Saved the way they saw themselves, as in a mirror.
  expect(await sides(page)).toEqual({ size: [192, 192], left: 'blue', right: 'red' });
  expect(await tracksLive(page)).toBe(0);
});

test('closing the camera turns it off', async ({ page }) => {
  await giveCamera(page, 'works');
  await page.goto('/');
  await openSource(page, 'Take a photo');
  await expect(page.getByRole('button', { name: 'Take the photo' })).toBeEnabled();
  expect(await tracksLive(page)).toBe(1);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect.poll(() => tracksLive(page)).toBe(0);
});

for (const [reason, text] of [
  ['NotAllowedError', /blocked for this page/],
  ['NotReadableError', /did not start/],
] as const) {
  test(`the camera app takes over after ${reason}`, async ({ page }) => {
    await giveCamera(page, reason);
    await page.goto('/');
    await openSource(page, 'Take a photo');
    await expect(page.getByRole('alert')).toHaveText(text);
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Open the camera app' }).click();
    expect(await (await chooser).element().getAttribute('capture')).toBe('user');
  });
}

test('a browser without a camera of its own opens the camera app at once', async ({ page }) => {
  await giveCamera(page, 'none');
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await openSource(page, 'Take a photo');
  expect(await (await chooser).element().getAttribute('capture')).toBe('user');
});

test('the gallery takes a full-size photo, and says so when a file cannot be opened', async ({ page }) => {
  await page.goto('/');
  const choose = async (file: { name: string; mimeType: string; buffer: Buffer }) => {
    const chooser = page.waitForEvent('filechooser');
    await openSource(page, 'Choose from the gallery');
    await (await chooser).setFiles(file);
  };
  await choose({ name: '20260101.heic', mimeType: 'image/heic', buffer: Buffer.from('not a picture') });
  await expect(page.getByRole('alert')).toContainText('cannot open that picture');

  const photo = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 8160;
    canvas.height = 6120;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#f00';
    context.fillRect(0, 0, 4080, 6120);
    context.fillStyle = '#00f';
    context.fillRect(4080, 0, 4080, 6120);
    return canvas.toDataURL('image/jpeg', 0.6).split(',')[1]!;
  });
  await choose({ name: '20260102.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(photo, 'base64') });
  await expect(page.getByRole('alert')).toBeHidden();
  expect(await sides(page)).toEqual({ size: [192, 192], left: 'red', right: 'blue' });
});

test('the same button takes the picture away again', async ({ page }) => {
  await giveCamera(page, 'works');
  await page.goto('/');
  await openSource(page, 'Take a photo');
  await page.getByRole('button', { name: 'Take the photo' }).click();
  await expect(page.locator('.avatar-face img')).toBeVisible();
  await openSource(page, 'Remove the picture');
  await expect(page.locator('.avatar-face img')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Choose a picture' })).toBeVisible();
});
