import { createServer, type AddressInfo, type Server } from 'node:net';

export interface Received {
  to: string;
  subject: string;
  text: string;
  /** The six digits, if there are any. */
  code?: string;
}

/** Subjects in Thai are written in pieces that have to be put together again. */
function decodeWords(value: string): string {
  return value
    .replace(/\?=\s+=\?/g, '?==?')
    .replace(/=\?UTF-8\?([BQ])\?([^?]*)\?=/gi, (_all, kind: string, data: string) =>
      kind.toUpperCase() === 'B' ? Buffer.from(data, 'base64').toString('latin1') : decodeQuoted(data.replaceAll('_', ' ')),
    );
}
const decodeQuoted = (data: string) => data.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_all, hex: string) => String.fromCharCode(parseInt(hex, 16)));
const utf8 = (latin: string) => Buffer.from(latin, 'latin1').toString('utf8');

function read(to: string, raw: string): Received {
  const [head = '', ...rest] = raw.split('\r\n\r\n');
  const header = (name: string) => new RegExp(`^${name}:\\s*((?:.*)(?:\\r\\n[ \\t].*)*)`, 'im').exec(head)?.[1]?.replace(/\r\n[ \t]/g, ' ') ?? '';
  const body = rest.join('\r\n\r\n');
  const encoding = header('Content-Transfer-Encoding').toLowerCase();
  const text = encoding === 'base64' ? Buffer.from(body, 'base64').toString('utf8') : utf8(encoding === 'quoted-printable' ? decodeQuoted(body) : body);
  return { to, subject: utf8(decodeWords(header('Subject'))), text, code: /\b\d{6}\b/.exec(text)?.[0] };
}

/** A mail server that keeps what it is given. Enough of one for the tests to read their codes. */
export async function openMailbox(port = 0): Promise<{ port: number; letters: Received[]; last: (to: string) => Received | undefined; refuse: (on: boolean) => void; close: () => void }> {
  const letters: Received[] = [];
  let refusing = false;
  const server: Server = createServer((socket) => {
    let [to, buffer, inData] = ['', '', false];
    const say = (line: string) => socket.write(`${line}\r\n`);
    say('220 mailbox');
    socket.on('error', () => undefined);
    socket.on('data', (chunk) => {
      buffer += chunk.toString('latin1');
      for (;;) {
        const end = buffer.indexOf(inData ? '\r\n.\r\n' : '\r\n');
        if (end < 0) return;
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + (inData ? 5 : 2));
        if (inData) {
          letters.push(read(to, line.replace(/^\.\./gm, '.')));
          inData = false;
          say('250 kept');
        } else if (/^(EHLO|HELO)/i.test(line)) say('250-mailbox\r\n250 AUTH PLAIN LOGIN');
        else if (/^AUTH/i.test(line)) say(refusing ? '535 wrong password' : '235 welcome');
        else if (/^RCPT TO:<([^>]*)>/i.test(line)) {
          to = /<([^>]*)>/.exec(line)![1]!;
          say('250 ok');
        } else if (/^DATA/i.test(line)) {
          inData = true;
          say('354 go on');
        } else if (/^QUIT/i.test(line)) {
          say('221 bye');
          socket.end();
        } else say('250 ok');
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  return {
    port: (server.address() as AddressInfo).port,
    letters,
    last: (to) => letters.filter((letter) => letter.to === to).at(-1),
    refuse: (on) => void (refusing = on),
    close: () => void server.close(),
  };
}
