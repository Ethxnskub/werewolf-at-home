import { useId, useRef, useState, type ReactNode } from 'react';
import type { Language } from '../api';
import { shrinkPicture } from '../avatar';
import { pick } from '../i18n';
import { initials } from './Avatar';
import { Icon } from './ui';

/** Choose, change or remove your own picture. */
export function AvatarPicker({
  name,
  picture,
  lang,
  onChange,
  children
}: {
  name: string;
  /** Anything an image can show, or null for the initials. */
  picture: string | null;
  lang: Language;
  /** Gets a small JPEG data URL, or null to go back to the initials. */
  onChange: (picture: string | null) => Promise<void> | void;
  /** Text above the buttons. */
  children?: ReactNode;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (next: () => Promise<string | null>, failure: string) => {
    setBusy(true);
    setError('');
    try {
      await onChange(await next());
    } catch {
      setError(failure);
    }
    setBusy(false);
  };

  return (
    <div className="avatar-picker">
      <label className="avatar-face" htmlFor={inputId} data-busy={busy || undefined}>
        {picture ? <img className="photo" src={picture} alt="" /> : name.trim() ? initials(name) : <Icon name="camera" size={22} />}
        <span className="avatar-badge" aria-hidden="true">
          <Icon name="camera" size={13} />
        </span>
      </label>
      <div className="avatar-copy">
        {children}
        <input
          id={inputId}
          ref={inputRef}
          className="sr-only avatar-input"
          type="file"
          accept="image/*"
          disabled={busy}
          aria-label={picture ? pick(lang, 'Change your picture', 'เปลี่ยนรูปของคุณ') : pick(lang, 'Add your picture', 'เพิ่มรูปของคุณ')}
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Picking the same file again should count as a change.
            event.target.value = '';
            if (file) {
              void run(
                () => shrinkPicture(file),
                pick(lang, 'That picture did not work. Try another one.', 'ใช้รูปนี้ไม่ได้ ลองรูปอื่น')
              );
            }
          }}
        />
        <div className="avatar-actions">
          <button type="button" className="btn btn-sm" disabled={busy} tabIndex={-1} aria-hidden="true" onClick={() => inputRef.current?.click()}>
            {busy
              ? pick(lang, 'Saving…', 'กำลังบันทึก…')
              : picture
                ? pick(lang, 'Change picture', 'เปลี่ยนรูป')
                : pick(lang, 'Add a picture', 'เพิ่มรูป')}
          </button>
          {picture && (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              disabled={busy}
              onClick={() => void run(() => Promise.resolve(null), pick(lang, 'Could not remove it. Try again.', 'ลบไม่สำเร็จ ลองอีกครั้ง'))}
            >
              {pick(lang, 'Remove', 'ลบ')}
            </button>
          )}
        </div>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
