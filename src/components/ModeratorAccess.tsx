import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, errorText, verifyModeratorPassword, type Language } from '../api';
import { pick } from '../i18n';
import { loadRoute } from '../routes';
import { Icon } from './ui';
import { storage } from '../storage';

export function ModeratorPasswordForm({
  lang,
  inputId,
  onUnlocked,
  onCancel
}: {
  lang: Language;
  inputId: string;
  onUnlocked: () => void;
  onCancel?: () => void;
}) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!password) {
      setError(pick(lang, 'Enter the moderator password.', 'กรอกรหัสผ่านผู้ดำเนินเกม'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const session = await verifyModeratorPassword(password);
      storage.unlockModerator(session.token);
      setPassword('');
      onUnlocked();
    } catch (err) {
      if (err instanceof ApiError && err.message === 'invalid_password') {
        setError(pick(lang, 'Incorrect password. Try again.', 'รหัสผ่านไม่ถูกต้อง ลองอีกครั้ง'));
      } else if (err instanceof ApiError && err.message === 'moderator_password_unset') {
        setError(
          pick(
            lang,
            'This server has no moderator password yet. Set MODERATOR_PASSWORD in Vercel, then redeploy.',
            'เซิร์ฟเวอร์นี้ยังไม่มีรหัสผ่านผู้ดำเนินเกม ตั้งค่า MODERATOR_PASSWORD ใน Vercel แล้ว deploy ใหม่'
          )
        );
      } else if (err instanceof ApiError && err.message === 'storage_not_configured') {
        setError(
          pick(
            lang,
            'This server has no database yet. Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in Vercel, then redeploy.',
            'เซิร์ฟเวอร์นี้ยังไม่มีฐานข้อมูล ตั้งค่า TURSO_DATABASE_URL และ TURSO_AUTH_TOKEN ใน Vercel แล้ว deploy ใหม่'
          )
        );
      } else {
        setError(errorText(err, pick(lang, 'Could not verify the password.', 'ตรวจสอบรหัสผ่านไม่สำเร็จ')));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="mod-access-form" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor={inputId}>{pick(lang, 'Moderator password', 'รหัสผ่านผู้ดำเนินเกม')}</label>
        <input
          id={inputId}
          className="input"
          type="password"
          autoComplete="current-password"
          autoFocus
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="mod-access-actions">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? pick(lang, 'Checking…', 'กำลังตรวจสอบ…') : pick(lang, 'Unlock console', 'ปลดล็อกคอนโซล')}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            {pick(lang, 'Cancel', 'ยกเลิก')}
          </button>
        )}
      </div>
    </form>
  );
}

function ModeratorPasswordDialog({
  lang,
  inputId,
  onClose,
  onUnlocked
}: {
  lang: Language;
  inputId: string;
  onClose: () => void;
  onUnlocked: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  // The console arrives while the password is being typed.
  useEffect(() => {
    void loadRoute('/host').catch(() => undefined);
  }, []);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    document.body.classList.add('mod-dialog-open');
    return () => {
      document.body.classList.remove('mod-dialog-open');
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="mod-dialog"
      aria-labelledby={`${inputId}-title`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      <div className="mod-dialog-body">
        <header className="mod-dialog-head">
          <h2 id={`${inputId}-title`}>{pick(lang, 'Unlock the console', 'ปลดล็อกคอนโซล')}</h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label={pick(lang, 'Close', 'ปิด')}
          >
            <Icon name="close" />
          </button>
        </header>
        <ModeratorPasswordForm lang={lang} inputId={inputId} onUnlocked={onUnlocked} onCancel={onClose} />
      </div>
    </dialog>
  );
}

export function ModeratorAccessCard({ lang, onUnlocked }: { lang: Language; onUnlocked: () => void }) {
  const [open, setOpen] = useState(false);

  return (
    <section className="pl-card mod-access">
      <div className="mod-access-row">
        <div className="mod-access-copy">
          <p className="section-label">{pick(lang, 'Running this game?', 'คุณเป็นผู้ดำเนินเกม?')}</p>
          <p className="muted small">
            {pick(lang, 'Open the moderator console to set up the room.', 'เปิดคอนโซลผู้ดำเนินเกมเพื่อตั้งค่าห้อง')}
          </p>
        </div>
        <button type="button" className="btn btn-sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
          {pick(lang, 'Moderator access', 'สำหรับผู้ดำเนินเกม')}
        </button>
      </div>
      {open && (
        <ModeratorPasswordDialog
          lang={lang}
          inputId="moderator-password-host"
          onClose={() => setOpen(false)}
          onUnlocked={onUnlocked}
        />
      )}
    </section>
  );
}
