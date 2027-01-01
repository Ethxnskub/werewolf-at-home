import { useEffect, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react';
import { confirmAccount, forgotPassword, logIn, registerAccount, resetPassword, type Language } from '../api';
import { CodeInput } from '../components/CodeInput';
import { SegmentedTabs } from '../components/SegmentedTabs';
import { Icon } from '../components/ui';
import { pick } from '../i18n';
import { startSession } from './account';
import { problemOf, type AccountField, type Problem } from './problems';

const CODE_LENGTH = 6;
const RESEND_SECONDS = 60;

type Step = 'login' | 'register' | 'forgot' | 'code' | 'reset';

/** Logging in, signing up, and getting back in without the password. */
export function AccountCard({ lang, hasLinkCode }: { lang: Language; hasLinkCode: boolean }) {
  const [step, setStep] = useState<Step>('login');
  const [values, setValues] = useState({ login: '', email: '', username: '', password: '', code: '' });
  const [ticket, setTicket] = useState('');
  const [sentAt, setSentAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  const edit = (field: AccountField, value: string) => {
    setValues((before) => ({ ...before, [field]: value }));
    setProblem(null);
  };
  const go = (next: Step) => {
    setStep(next);
    setProblem(null);
    setValues((before) => ({ ...before, password: '', code: '' }));
  };
  const attempt = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    await work().catch((error: unknown) => setProblem(problemOf(error, lang)));
    setBusy(false);
  };

  const askForCode = async () => {
    const { email, username, password } = values;
    const answer = step === 'register' || step === 'code' ? await registerAccount({ email, username, password, language: lang }) : await forgotPassword(email, lang);
    setTicket(answer.ticket);
    setSentAt(Date.now());
    setValues((before) => ({ ...before, code: '' }));
  };
  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const { login, password, code } = values;
    void attempt(async () => {
      if (step === 'login') startSession(await logIn(login, password));
      else if (step === 'code') startSession(await confirmAccount(ticket, code));
      else if (step === 'reset') startSession(await resetPassword(ticket, code, password));
      else {
        await askForCode();
        setStep(step === 'register' ? 'code' : 'reset');
      }
    });
  };

  const field = (name: AccountField, label: string, props: InputHTMLAttributes<HTMLInputElement>, hint?: string) => (
    <Field
      name={name}
      label={label}
      hint={hint}
      error={problem?.field === name ? problem.text : undefined}
      input={{ value: values[name], onChange: (event) => edit(name, event.target.value), ...props }}
      lang={lang}
    />
  );
  const gmail = () =>
    field('email', 'Gmail', { type: 'email', inputMode: 'email', autoComplete: 'email', placeholder: 'name@gmail.com', autoCapitalize: 'none', spellCheck: false });
  const code = () => (
    <div className="field">
      <label htmlFor="account-code">{pick(lang, 'Code from the email', 'รหัสจากอีเมล')}</label>
      <CodeInput
        id="account-code"
        length={CODE_LENGTH}
        value={values.code}
        autoComplete="one-time-code"
        invalid={problem?.field === 'code'}
        describedBy={problem?.field === 'code' ? 'account-code-error' : undefined}
        onChange={(next) => edit('code', next)}
      />
      {problem?.field === 'code' && (
        <p className="field-error" id="account-code-error" role="alert">
          {problem.text}
        </p>
      )}
    </div>
  );

  const entering = step === 'login' || step === 'register';
  const ready = {
    login: Boolean(values.login.trim() && values.password),
    register: Boolean(values.email.trim() && values.username.trim() && values.password),
    forgot: Boolean(values.email.trim()),
    code: values.code.length === CODE_LENGTH,
    reset: values.code.length === CODE_LENGTH && Boolean(values.password)
  }[step];
  const label = {
    login: pick(lang, 'Log in', 'เข้าสู่ระบบ'),
    register: pick(lang, 'Send me a code', 'ส่งรหัสให้ฉัน'),
    forgot: pick(lang, 'Send me a code', 'ส่งรหัสให้ฉัน'),
    code: pick(lang, 'Create my account', 'สร้างบัญชี'),
    reset: pick(lang, 'Save and log in', 'บันทึกและเข้าสู่ระบบ')
  }[step];

  return (
    <section className="pl-card join-card account-card">
      <h2 className="join-heading">
        {
          {
            login: pick(lang, 'Log in to play', 'เข้าสู่ระบบเพื่อเล่น'),
            register: pick(lang, 'Create your account', 'สร้างบัญชีของคุณ'),
            forgot: pick(lang, 'Forgot your password?', 'ลืมรหัสผ่าน?'),
            code: pick(lang, 'Check your Gmail', 'ตรวจสอบ Gmail ของคุณ'),
            reset: pick(lang, 'Choose a new password', 'ตั้งรหัสผ่านใหม่')
          }[step]
        }
      </h2>
      <p className="muted">
        {
          {
            login: hasLinkCode
              ? pick(lang, 'Your room code is saved. Log in and take your seat.', 'เก็บรหัสห้องไว้ให้แล้ว เข้าสู่ระบบแล้วนั่งได้เลย')
              : pick(lang, 'Your wins count for your account, whatever nickname you play with.', 'ชัยชนะนับให้บัญชีของคุณ ไม่ว่าจะเล่นด้วยชื่อเล่นอะไร'),
            register: pick(lang, 'Once for every game night. You still choose a nickname each time.', 'สมัครครั้งเดียวเล่นได้ตลอด และยังเลือกชื่อเล่นได้ทุกครั้ง'),
            forgot: pick(lang, 'We send a code to the Gmail of your account.', 'เราจะส่งรหัสไปที่ Gmail ของบัญชีคุณ'),
            code: pick(lang, `We sent 6 digits to ${values.email}. Look in Spam too.`, `ส่งรหัส 6 หลักไปที่ ${values.email} แล้ว ลองดูในสแปมด้วย`),
            reset: pick(lang, `If ${values.email} has an account, 6 digits are on their way. Look in Spam too.`, `ถ้า ${values.email} มีบัญชี รหัส 6 หลักกำลังส่งไป ลองดูในสแปมด้วย`)
          }[step]
        }
      </p>
      {entering && (
        <SegmentedTabs
          label={pick(lang, 'Account', 'บัญชี')}
          idPrefix="account"
          value={step}
          onChange={go}
          items={[
            { value: 'login', label: pick(lang, 'Log in', 'เข้าสู่ระบบ') },
            { value: 'register', label: pick(lang, 'Register', 'สมัครบัญชี') }
          ]}
        />
      )}
      <form
        onSubmit={submit}
        noValidate
        {...(entering && { id: `account-panel-${step}`, role: 'tabpanel', 'aria-labelledby': `account-tab-${step}` })}
      >
        {step === 'login' && (
          <>
            {field('login', pick(lang, 'Username or Gmail', 'ชื่อผู้ใช้หรือ Gmail'), { autoComplete: 'username', autoCapitalize: 'none', spellCheck: false })}
            {field('password', pick(lang, 'Password', 'รหัสผ่าน'), { autoComplete: 'current-password' })}
          </>
        )}
        {step === 'register' && (
          <>
            {gmail()}
            {field(
              'username',
              pick(lang, 'Username', 'ชื่อผู้ใช้'),
              { autoComplete: 'username', autoCapitalize: 'none', spellCheck: false, maxLength: 16 },
              pick(lang, 'Shown behind your nickname: Nick (username). It cannot be changed later.', 'แสดงหลังชื่อเล่น: ชื่อเล่น (username) เปลี่ยนภายหลังไม่ได้')
            )}
            {field('password', pick(lang, 'Password', 'รหัสผ่าน'), { autoComplete: 'new-password' }, pick(lang, 'At least 8 characters.', 'อย่างน้อย 8 ตัวอักษร'))}
          </>
        )}
        {step === 'forgot' && gmail()}
        {step === 'code' && code()}
        {step === 'reset' && (
          <>
            {code()}
            {field('password', pick(lang, 'New password', 'รหัสผ่านใหม่'), { autoComplete: 'new-password' }, pick(lang, 'At least 8 characters.', 'อย่างน้อย 8 ตัวอักษร'))}
          </>
        )}
        {problem && !problem.field && (
          <p className="error" role="alert">
            {problem.text}
          </p>
        )}
        {/* After a code the username may turn out to be gone, and that field is a step back. */}
        {problem?.field === 'username' && step === 'code' && (
          <p className="error" role="alert">
            {problem.text}
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy || !ready}>
          {busy ? pick(lang, 'One moment…', 'สักครู่…') : label}
          {!busy && <Icon name="arrow-right" size={18} className="arrow" />}
        </button>
      </form>
      <div className="account-links">
        {step === 'login' && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => go('forgot')}>
            {pick(lang, 'Forgot password?', 'ลืมรหัสผ่าน?')}
          </button>
        )}
        {(step === 'code' || step === 'reset') && (
          <Resend key={sentAt} lang={lang} busy={busy} onResend={() => void attempt(askForCode)} />
        )}
        {!entering && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => (step === 'code' ? (setStep('register'), setProblem(null)) : go('login'))}
          >
            <Icon name="arrow-left" size={16} />
            {step === 'code' ? pick(lang, 'Change my details', 'แก้ไขข้อมูล') : pick(lang, 'Back to log in', 'กลับไปเข้าสู่ระบบ')}
          </button>
        )}
      </div>
      {step === 'register' && (
        <p className="small muted account-privacy">
          {pick(
            lang,
            'Your Gmail is only used to send you codes. Other players never see it.',
            'ใช้ Gmail เพื่อส่งรหัสให้คุณเท่านั้น ผู้เล่นคนอื่นจะไม่เห็น'
          )}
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
  hint?: string;
  error?: string;
  input: InputHTMLAttributes<HTMLInputElement>;
  lang: Language;
}) {
  const [shown, setShown] = useState(false);
  const id = `account-${name}`;
  const secret = name === 'password';
  let eye: ReactNode = null;
  if (secret) {
    eye = (
      <button
        type="button"
        className="btn btn-ghost btn-icon account-eye"
        aria-pressed={shown}
        aria-label={pick(lang, 'Show the password', 'แสดงรหัสผ่าน')}
        onClick={() => setShown(!shown)}
      >
        <Icon name="eye" size={18} />
      </button>
    );
  }
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="account-input">
        <input
          id={id}
          className="input"
          type={secret && !shown ? 'password' : 'text'}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${id}-note` : undefined}
          {...input}
        />
        {eye}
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
function Resend({ lang, busy, onResend }: { lang: Language; busy: boolean; onResend: () => void }) {
  const [left, setLeft] = useState(RESEND_SECONDS);
  useEffect(() => {
    if (left === 0) return;
    const timer = window.setTimeout(() => setLeft(left - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [left]);
  return (
    <button type="button" className="btn btn-ghost btn-sm" disabled={busy || left > 0} onClick={onResend}>
      {left > 0 ? pick(lang, `New code in ${left} s`, `ขอรหัสใหม่ได้ใน ${left} วิ`) : pick(lang, 'Send a new code', 'ส่งรหัสใหม่')}
    </button>
  );
}
