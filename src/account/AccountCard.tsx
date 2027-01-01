import { useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react';
import { isGmail, isPassword, isUsername, MAX_USERNAME, MIN_PASSWORD } from '../../shared/accounts';
import { ApiError, confirmAccount, forgotPassword, logIn, registerAccount, resendCode, resetPassword, type Language } from '../api';
import { CodeInput } from '../components/CodeInput';
import { prefersReducedMotion } from '../components/motion';
import { SegmentedTabs } from '../components/SegmentedTabs';
import { StepProgress } from '../components/StepProgress';
import { Icon } from '../components/ui';
import { pick } from '../i18n';
import { storage } from '../storage';
import { startSession } from './account';
import { problemOf, type AccountField, type Problem } from './problems';
import { strengthOf, type Strength } from './strength';

const CODE_LENGTH = 6;
const RESEND_SECONDS = 60;

type Step = 'login' | 'register' | 'forgot' | 'code' | 'reset';
type Problems = Partial<Record<AccountField | 'form', string>>;

/** What each step asks for, in the order it is filled in. */
const FIELDS: Record<Step, AccountField[]> = {
  login: ['login', 'password'],
  register: ['email', 'username', 'password'],
  forgot: ['email'],
  code: ['code'],
  reset: ['code', 'password']
};

/** Logging in, signing up, and getting back in without the password. */
export function AccountCard({ lang, hasLinkCode }: { lang: Language; hasLinkCode: boolean }) {
  // Reading the code means leaving for the mail app, and phones like to reload a page that was left.
  const [pending, setPending] = useState(() => storage.getPendingCode());
  const [step, setStep] = useState<Step>(pending ? (pending.purpose === 'register' ? 'code' : 'reset') : 'login');
  const [values, setValues] = useState({ login: '', email: pending?.email ?? '', username: '', password: '', code: '' });
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<Problems>({});
  const [resent, setResent] = useState(false);
  const cardRef = useRef<HTMLElement>(null);
  const entering = step === 'login' || step === 'register';

  const edit = (field: AccountField, value: string) => {
    setValues((before) => ({ ...before, [field]: value }));
    setProblems((before) => ({ ...before, [field]: undefined, form: undefined }));
  };
  /** Goes on to a step that was not chosen by its tab, so the eye and the cursor have to follow. */
  const goOn = (next: Step) => {
    setStep(next);
    setProblems({});
    window.setTimeout(() => {
      cardRef.current?.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      cardRef.current?.querySelector('input')?.focus({ preventScroll: true });
    }, 0);
  };
  const leaveCode = (next: Step) => {
    storage.setPendingCode(null);
    setPending(null);
    setValues((before) => ({ ...before, code: '', password: '' }));
    goOn(next);
  };
  const switchTab = (next: 'login' | 'register') => {
    setStep(next);
    setProblems({});
    // What was typed in one is not asked again in the other.
    setValues((before) => ({
      ...before,
      password: '',
      login: before.login || before.username || before.email,
      email: before.email || (before.login.includes('@') ? before.login : '')
    }));
  };

  /** What is wrong with a field before the server sees it. */
  const check = (field: AccountField, value: string): string | undefined => {
    const as = (code: string) => problemOf(new ApiError(400, code), lang).text;
    if (field === 'email' && !isGmail(value.trim())) return as('invalid_email');
    if (field === 'username' && !isUsername(value.trim())) return as('invalid_username');
    if (field === 'password' && step !== 'login' && !isPassword(value)) return as('weak_password');
    if (field === 'code' && value.length < CODE_LENGTH) return pick(lang, 'Enter all 6 digits.', 'กรอกรหัสให้ครบ 6 หลัก');
    if (field === 'login' && !value.trim()) return pick(lang, 'Enter your username or Gmail.', 'กรอกชื่อผู้ใช้หรือ Gmail');
    if (field === 'password' && !value) return pick(lang, 'Enter your password.', 'กรอกรหัสผ่าน');
    return undefined;
  };
  const show = (found: Problems) => {
    setProblems(found);
    const first = FIELDS[step].find((field) => found[field]);
    if (first) document.getElementById(`account-${first}`)?.focus();
  };
  const attempt = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setProblems({});
    await work().catch((error: unknown) => {
      const { field, text }: Problem = problemOf(error, lang);
      // After the code the username may turn out to be gone, and that field is a step back.
      show({ [field && FIELDS[step].includes(field) ? field : 'form']: text });
    });
    setBusy(false);
  };
  const awaitCode = (purpose: 'register' | 'reset', ticket: string) => {
    const next = { purpose, ticket, email: values.email.trim().toLowerCase(), sentAt: Date.now() };
    storage.setPendingCode(next);
    setPending(next);
    setResent(false);
    setValues((before) => ({ ...before, code: '', password: '' }));
    goOn(purpose === 'register' ? 'code' : 'reset');
  };

  const send = (code = values.code) => {
    const { login, email, username, password } = values;
    const ticket = pending?.ticket ?? '';
    const finish = async (session: ReturnType<typeof logIn>) => {
      const begun = await session;
      storage.setPendingCode(null);
      startSession(begun);
    };
    void attempt(async () => {
      if (step === 'login') await finish(logIn(login.trim(), password));
      else if (step === 'code') await finish(confirmAccount(ticket, code));
      else if (step === 'reset') await finish(resetPassword(ticket, code, password));
      else if (step === 'forgot') awaitCode('reset', (await forgotPassword(email.trim(), lang)).ticket);
      else awaitCode('register', (await registerAccount({ email: email.trim(), username: username.trim(), password, language: lang })).ticket);
    });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found: Problems = {};
    for (const field of FIELDS[step]) found[field] = check(field, values[field]);
    if (Object.values(found).some(Boolean)) show(found);
    else send();
  };
  const resend = () =>
    void attempt(async () => {
      if (!pending) return;
      await resendCode(pending.ticket);
      const next = { ...pending, sentAt: Date.now() };
      storage.setPendingCode(next);
      setPending(next);
      setValues((before) => ({ ...before, code: '' }));
      setResent(true);
    });

  const field = (name: AccountField, label: string, props: InputHTMLAttributes<HTMLInputElement>, hint?: ReactNode) => (
    <Field
      name={name}
      label={label}
      hint={hint}
      error={problems[name]}
      input={{
        value: values[name],
        onChange: (event) => edit(name, event.target.value),
        // Not while someone is still typing, and not for a field they only passed through.
        onBlur: () => step !== 'login' && values[name] && setProblems((before) => ({ ...before, [name]: check(name, values[name]) })),
        ...props
      }}
      lang={lang}
    />
  );
  const gmail = () =>
    field('email', 'Gmail', {
      name: 'email',
      type: 'email',
      inputMode: 'email',
      autoComplete: 'email',
      placeholder: 'name@gmail.com',
      autoCapitalize: 'none',
      spellCheck: false,
      enterKeyHint: step === 'forgot' ? 'send' : 'next'
    });
  const newPassword = (label: string) => {
    const strength = strengthOf(values.password, [values.username, values.email]);
    return field(
      'password',
      label,
      { name: 'new-password', autoComplete: 'new-password', enterKeyHint: 'send' },
      <PasswordHint strength={strength} empty={!values.password} lang={lang} />
    );
  };
  const code = () => (
    <div className="field">
      <label htmlFor="account-code">{pick(lang, 'Code from the email', 'รหัสจากอีเมล')}</label>
      <CodeInput
        id="account-code"
        length={CODE_LENGTH}
        value={values.code}
        autoComplete="one-time-code"
        invalid={Boolean(problems.code)}
        describedBy={problems.code ? 'account-code-note' : undefined}
        onChange={(next) => {
          edit('code', next);
          // The last digit says it all when there is nothing else to fill in.
          if (next.length < CODE_LENGTH) return;
          if (step === 'code') send(next);
          else document.getElementById('account-password')?.focus();
        }}
      />
      {problems.code && (
        <p className="field-error" id="account-code-note" role="alert">
          {problems.code}
        </p>
      )}
    </div>
  );

  const email = <strong className="account-address">{pending?.email ?? values.email}</strong>;
  const copy: Record<Step, { title: string; text: ReactNode; button: string }> = {
    login: {
      title: pick(lang, 'Log in to play', 'เข้าสู่ระบบเพื่อเล่น'),
      text: hasLinkCode
        ? pick(lang, 'Your room code is saved. Log in and take your seat.', 'เก็บรหัสห้องไว้ให้แล้ว เข้าสู่ระบบแล้วนั่งได้เลย')
        : pick(lang, 'Your wins count for your account, whatever nickname you play with.', 'ชัยชนะนับให้บัญชีของคุณ ไม่ว่าจะเล่นด้วยชื่อเล่นอะไร'),
      button: pick(lang, 'Log in', 'เข้าสู่ระบบ')
    },
    register: {
      title: pick(lang, 'Create your account', 'สร้างบัญชีของคุณ'),
      text: pick(lang, 'Once for every game night. You still choose a nickname each time.', 'สมัครครั้งเดียวเล่นได้ตลอด และยังเลือกชื่อเล่นได้ทุกครั้ง'),
      button: pick(lang, 'Send me a code', 'ส่งรหัสให้ฉัน')
    },
    forgot: {
      title: pick(lang, 'Forgot your password?', 'ลืมรหัสผ่าน?'),
      text: pick(lang, 'We send a code to the Gmail of your account.', 'เราจะส่งรหัสไปที่ Gmail ของบัญชีคุณ'),
      button: pick(lang, 'Send me a code', 'ส่งรหัสให้ฉัน')
    },
    code: {
      title: pick(lang, 'Check your Gmail', 'ตรวจสอบ Gmail'),
      text: (
        <>
          {pick(lang, 'We sent 6 digits to', 'ส่งรหัส 6 หลักไปที่')} {email}
        </>
      ),
      button: pick(lang, 'Create my account', 'สร้างบัญชี')
    },
    reset: {
      title: pick(lang, 'Choose a new password', 'ตั้งรหัสผ่านใหม่'),
      text: (
        <>
          {pick(lang, 'If there is an account, 6 digits are on their way to', 'ถ้ามีบัญชี รหัส 6 หลักกำลังส่งไปที่')} {email}
        </>
      ),
      button: pick(lang, 'Save and log in', 'บันทึกและเข้าสู่ระบบ')
    }
  };
  const { title, text, button } = copy[step];
  const waiting = step === 'code' || step === 'reset';

  return (
    <section className="pl-card join-card account-card" ref={cardRef}>
      <h2 className="join-heading">{title}</h2>
      <p className="muted">{text}</p>
      {entering ? (
        <SegmentedTabs
          label={pick(lang, 'Account', 'บัญชี')}
          idPrefix="account"
          value={step}
          onChange={switchTab}
          items={[
            { value: 'login', label: pick(lang, 'Log in', 'เข้าสู่ระบบ') },
            { value: 'register', label: pick(lang, 'Register', 'สมัครบัญชี') }
          ]}
        />
      ) : (
        <StepProgress current={waiting ? 2 : 1} total={2} label={pick(lang, 'Step', 'ขั้นตอน')} />
      )}
      <form
        key={step}
        className="account-form"
        onSubmit={submit}
        noValidate
        {...(entering && { id: `account-panel-${step}`, role: 'tabpanel', 'aria-labelledby': `account-tab-${step}` })}
      >
        {step === 'login' && (
          <>
            {field('login', pick(lang, 'Username or Gmail', 'ชื่อผู้ใช้หรือ Gmail'), {
              name: 'username',
              autoComplete: 'username',
              autoCapitalize: 'none',
              spellCheck: false,
              enterKeyHint: 'next'
            })}
            {field('password', pick(lang, 'Password', 'รหัสผ่าน'), { name: 'password', autoComplete: 'current-password', enterKeyHint: 'go' })}
          </>
        )}
        {step === 'register' && (
          <>
            {gmail()}
            {field(
              'username',
              pick(lang, 'Username', 'ชื่อผู้ใช้'),
              { name: 'username', autoComplete: 'username', autoCapitalize: 'none', spellCheck: false, maxLength: MAX_USERNAME, enterKeyHint: 'next' },
              <>
                {pick(lang, 'Others see', 'คนอื่นจะเห็น')}{' '}
                <span className="account-preview">
                  {pick(lang, 'Nickname', 'ชื่อเล่น')} ({values.username.trim() || 'username'})
                </span>
                <br />
                {pick(lang, 'It cannot be changed later.', 'เปลี่ยนภายหลังไม่ได้')}
              </>
            )}
            {newPassword(pick(lang, 'Password', 'รหัสผ่าน'))}
          </>
        )}
        {step === 'forgot' && gmail()}
        {waiting && code()}
        {step === 'reset' && newPassword(pick(lang, 'New password', 'รหัสผ่านใหม่'))}
        {problems.form && (
          <p className="error" role="alert">
            {problems.form}
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
          {busy ? pick(lang, 'One moment…', 'สักครู่…') : button}
          {!busy && <Icon name="arrow-right" size={18} className="arrow" />}
        </button>
      </form>
      {waiting && (
        <div className="account-mail">
          <a className="btn btn-block" href="https://mail.google.com/" target="_blank" rel="noreferrer">
            {pick(lang, 'Open Gmail', 'เปิด Gmail')}
            <Icon name="arrow-right" size={16} className="arrow" />
          </a>
          <p className="small muted" role="status">
            {resent
              ? pick(lang, 'A new code is on its way. The one before no longer works.', 'ส่งรหัสใหม่แล้ว รหัสเดิมใช้ไม่ได้อีก')
              : step === 'code'
                ? pick(lang, 'Nothing there? Look in Spam. If you have an account already, the email says so.', 'ไม่เจออีเมล? ลองดูในสแปม ถ้ามีบัญชีอยู่แล้ว อีเมลจะบอก')
                : pick(lang, 'Nothing there? Look in Spam.', 'ไม่เจออีเมล? ลองดูในสแปม')}
          </p>
        </div>
      )}
      <div className="account-links">
        {step === 'login' && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setValues((before) => ({ ...before, password: '', email: before.email || (before.login.includes('@') ? before.login : '') }));
              goOn('forgot');
            }}
          >
            {pick(lang, 'Forgot password?', 'ลืมรหัสผ่าน?')}
          </button>
        )}
        {!entering && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => leaveCode(step === 'code' ? 'register' : 'login')}>
            <Icon name="arrow-left" size={16} />
            {step === 'code' ? pick(lang, 'Change my details', 'แก้ไขข้อมูล') : pick(lang, 'Back to log in', 'กลับไปเข้าสู่ระบบ')}
          </button>
        )}
        {waiting && pending && <Resend key={pending.sentAt} sentAt={pending.sentAt} lang={lang} busy={busy} onResend={resend} />}
      </div>
      {step === 'register' && (
        <p className="small muted account-privacy">
          <Icon name="shield" size={16} />
          {pick(lang, 'Your Gmail is only used to send you codes. Other players never see it.', 'ใช้ Gmail เพื่อส่งรหัสให้คุณเท่านั้น ผู้เล่นคนอื่นจะไม่เห็น')}
        </p>
      )}
    </section>
  );
}

function Field({
  name,
  label,
  hint,
  error,
  input,
  lang
}: {
  name: AccountField;
  label: string;
  hint?: ReactNode;
  error?: string;
  input: InputHTMLAttributes<HTMLInputElement>;
  lang: Language;
}) {
  const [shown, setShown] = useState(false);
  const id = `account-${name}`;
  const secret = name === 'password';
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="account-input">
        <input
          id={id}
          className="input"
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${id}-note` : undefined}
          type={secret && !shown ? 'password' : 'text'}
          {...input}
        />
        {secret && (
          <button
            type="button"
            className="btn btn-ghost btn-icon account-eye"
            aria-pressed={shown}
            aria-label={pick(lang, 'Show the password', 'แสดงรหัสผ่าน')}
            onClick={() => setShown(!shown)}
          >
            <Icon name="eye" size={18} />
          </button>
        )}
      </div>
      {(error || hint) && (
        <p className={error ? 'field-error' : 'small muted'} id={`${id}-note`} role={error ? 'alert' : undefined}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

/** Another code, once the first has had time to arrive. */
function Resend({ sentAt, lang, busy, onResend }: { sentAt: number; lang: Language; busy: boolean; onResend: () => void }) {
  const secondsLeft = () => Math.max(0, Math.ceil(RESEND_SECONDS - (Date.now() - sentAt) / 1000));
  const [left, setLeft] = useState(secondsLeft);
  useEffect(() => {
    // By the clock, as a page in the background counts slowly or not at all.
    const timer = window.setInterval(() => setLeft(secondsLeft()), 1000);
    return () => window.clearInterval(timer);
  });
  return (
    <button type="button" className="btn btn-ghost btn-sm tabular" disabled={busy || left > 0} onClick={onResend}>
      {left > 0 ? pick(lang, `New code in ${left} s`, `ขอรหัสใหม่ได้ใน ${left} วิ`) : pick(lang, 'Send a new code', 'ส่งรหัสใหม่')}
    </button>
  );
}

const STRENGTHS: Array<[string, string]> = [
  ['Too short', 'สั้นเกินไป'],
  ['Easy to guess', 'เดาง่าย'],
  ['Fair', 'พอใช้'],
  ['Good', 'ดี'],
  ['Strong', 'แข็งแรง']
];

/** After 21st.dev "Password Strength" by @ddoemonn (id 23542). Advice, apart from the length. */
function PasswordHint({ strength, empty, lang }: { strength: Strength; empty: boolean; lang: Language }) {
  return (
    <span className="strength" data-strength={empty ? undefined : strength}>
      <span className="strength-bars" aria-hidden="true">
        {[1, 2, 3, 4].map((step) => (
          <span key={step} data-on={(!empty && strength >= step) || undefined} />
        ))}
      </span>
      <span className="strength-text">
        <span className="account-rule" data-met={strength > 0 || undefined}>
          <Icon name="check" size={14} />
          {pick(lang, `At least ${MIN_PASSWORD} characters`, `อย่างน้อย ${MIN_PASSWORD} ตัวอักษร`)}
        </span>
        {!empty && strength > 0 && <strong className="strength-word">{pick(lang, ...STRENGTHS[strength]!)}</strong>}
      </span>
      {(strength === 1 || strength === 2) && (
        <span>{pick(lang, 'Longer is stronger: three or four random words work well.', 'ยิ่งยาวยิ่งดี ลองใช้คำสุ่มสามหรือสี่คำ')}</span>
      )}
    </span>
  );
}
