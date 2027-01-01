import fs from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { actionLabel } from '../src/i18n';
import { refusalText, thaiRefusal } from '../src/refusals';

/** Every sentence in the code that can refuse a player something. */
function sentences(): string[] {
  const server = path.join(__dirname, '../server');
  const files = ['game', 'game/night', 'handlers'].flatMap((folder) =>
    fs.readdirSync(path.join(server, folder)).filter((name) => name.endsWith('.ts')).map((name) => path.join(server, folder, name)),
  );
  const found = new Set<string>();
  for (const file of files) {
    if (/scripts\.ts$|win\.ts$|phases\.ts$/.test(file)) continue;
    const code = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    for (const [, , text] of code.matchAll(/(['`])((?:(?!\1).)+)\1/g)) {
      if (/^[A-Z$].*(\.|undo)$/.test(text!) && text!.includes(' ') && !/ended the game/.test(text!)) {
        found.add(text!.replace(/\$\{player\.name\}/, 'Ada').replace(/\$\{def\.en\}/, 'Seer').replace(/\$\{[^{}]*'s'[^{}]*\}/, 's').replace(/\$\{[^{}]*\}/g, '3'));
      }
    }
  }
  return [...found];
}

it('names every action a screen can send, in case it fails', () => {
  const src = path.join(__dirname, '../src');
  const code = (fs.readdirSync(src, { recursive: true }) as string[]).filter((name) => name.endsWith('.tsx')).map((name) => fs.readFileSync(path.join(src, name), 'utf8')).join('\n');
  const events = new Set([...code.matchAll(/(?:send|act)\((?:'\w+', )?'(\w+\.\w+)'/g)].map(([, event]) => event!));
  expect(events.size).toBeGreaterThan(15);
  expect([...events].filter((event) => actionLabel(event, 'en') === 'Send action')).toEqual([]);
});

it('tells Thai players in Thai why something did not work', () => {
  const all = sentences();
  expect(all.length).toBeGreaterThan(80);
  expect(all.filter((text) => !/[ก-๙]/.test(thaiRefusal(text) ?? ''))).toEqual([]);
  expect(refusalText('Do not include the name Ada.', 'th')).toBe('ห้ามใช้ชื่อ Ada');
  expect(refusalText('It is not night.', 'en')).toBe('It is not night.');
  expect(refusalText('constructor', 'th')).toBe('constructor');
});
