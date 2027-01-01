import type { Language } from './game/types.js';

// Accounts need a way to reach people. Without one they stay off, and everyone plays
// with a nickname only, as voice chat stays hidden without its own keys.

interface MailConfig {
  user: string;
  password: string;
  host: string;
  port: number;
}

function mailConfig(env: NodeJS.ProcessEnv = process.env): MailConfig | null {
  const { MAIL_USER: user, MAIL_PASSWORD: password } = env;
  if (!user || !password) return null;
  return {
    user,
    // Google shows an app password in four groups, and people copy it that way.
    password: password.replace(/\s+/g, ''),
    host: env.MAIL_HOST || 'smtp.gmail.com',
    port: Number(env.MAIL_PORT) || 465,
  };
}

/** Whether people have accounts here. */
export function accountsOn(): boolean {
  return mailConfig() !== null;
}

interface Letter {
  subject: string;
  text: string;
}

const SIGNED = '\n\nMoonlit Village';

export function codeLetter(purpose: 'register' | 'reset', code: string, language: Language): Letter {
  if (language === 'th') {
    return {
      subject: `${code} คือรหัส Moonlit Village ของคุณ`,
      text:
        (purpose === 'register' ? `รหัสสำหรับสมัครบัญชีของคุณคือ ${code}` : `รหัสสำหรับตั้งรหัสผ่านใหม่คือ ${code}`) +
        `\n\nรหัสใช้ได้ 10 นาที อย่าบอกรหัสนี้กับใคร หากคุณไม่ได้ขอรหัส ไม่ต้องทำอะไร${SIGNED}`,
    };
  }
  return {
    subject: `${code} is your Moonlit Village code`,
    text:
      (purpose === 'register' ? `Your code to finish signing up is ${code}` : `Your code to choose a new password is ${code}`) +
      `\n\nIt works for 10 minutes. Do not share it with anyone. If you did not ask for it, you can ignore this email.${SIGNED}`,
  };
}

/** To someone who signs up again. The page does not say that the address is known, this does. */
export function knownLetter(username: string, language: Language): Letter {
  return language === 'th'
    ? {
        subject: 'คุณมีบัญชี Moonlit Village อยู่แล้ว',
        text: `มีคนพยายามสมัครบัญชีด้วยอีเมลนี้ แต่คุณมีบัญชีอยู่แล้ว ชื่อผู้ใช้คือ ${username}\n\nเข้าสู่ระบบด้วยชื่อนี้ หรือเลือก “ลืมรหัสผ่าน” หากไม่ใช่คุณ ไม่ต้องทำอะไร${SIGNED}`,
      }
    : {
        subject: 'You already have a Moonlit Village account',
        text: `Someone tried to sign up with this address, but you already have an account. Your username is ${username}.\n\nLog in with it, or choose “Forgot password”. If it was not you, you can ignore this email.${SIGNED}`,
      };
}

async function openTransport(config: MailConfig) {
  const { user, password: pass, host, port } = config;
  // Loaded when it is needed, as most requests never send anything.
  const { createTransport } = await import('nodemailer');
  return createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    // Only a mail server on this computer, as in the tests, may do without encryption.
    ...(port !== 465 && host !== '127.0.0.1' && { requireTLS: true }),
  });
}

/** Resolves once the mail server has taken the letter. */
export async function sendMail(to: string, { subject, text }: Letter): Promise<void> {
  const config = mailConfig();
  if (!config) throw new Error('No mail account is configured.');
  const transport = await openTransport(config);
  await transport.sendMail({ from: { name: 'Moonlit Village', address: config.user }, to, subject, text });
}

/** Goes to the mail server without a letter. So an address without an account takes as long to answer as one with. */
export async function pretendToSend(): Promise<void> {
  const config = mailConfig();
  if (config) await (await openTransport(config)).verify().catch(() => undefined);
}
