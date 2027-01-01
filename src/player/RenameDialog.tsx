import { useRef, useState, type FormEvent, type RefObject } from 'react';
import type { Language } from '../api';
import { Modal } from '../components/Modal';
import { pick } from '../i18n';
import type { Send } from '../room/useSend';

interface RenameProps {
  name: string;
  /** The names that are taken. */
  others: string[];
  lang: Language;
  send: Send;
  onClose: () => void;
}

/** Starts over each time the window opens. */
function RenameForm({ inputRef, name, others, lang, send, onClose }: RenameProps & { inputRef: RefObject<HTMLInputElement> }) {
  const [draft, setDraft] = useState(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const next = draft.trim();
    if (!next) return setError(pick(lang, 'Enter your name.', 'กรอกชื่อของคุณ'));
    if (next === name) return onClose();
    if (others.some((other) => other.trim().toLowerCase() === next.toLowerCase())) {
      return setError(pick(lang, 'Someone here already has that name.', 'มีคนในห้องใช้ชื่อนี้แล้ว'));
    }
    setBusy(true);
    if (await send('player.rename', { name: next })) return onClose();
    setBusy(false);
    setError(pick(lang, 'Your name was not changed. Try again.', 'เปลี่ยนชื่อไม่สำเร็จ ลองอีกครั้ง'));
  };

  return (
    <form className="rename-form" onSubmit={(event) => void save(event)} noValidate>
      <input
        ref={inputRef}
        className="input"
        value={draft}
        maxLength={24}
        autoComplete="nickname"
        enterKeyHint="done"
        aria-label={pick(lang, 'Your name', 'ชื่อของคุณ')}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? 'rename-error' : undefined}
        onFocus={(event) => event.target.select()}
        onChange={(event) => {
          setDraft(event.target.value);
          setError('');
        }}
      />
      {error && (
        <p className="field-error" id="rename-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
        {busy ? pick(lang, 'Saving…', 'กำลังบันทึก…') : pick(lang, 'Save', 'บันทึก')}
      </button>
    </form>
  );
}

/** Another name for the same seat, until the game starts. */
export function RenameDialog({ open, ...form }: RenameProps & { open: boolean }) {
  const { lang, onClose } = form;
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={pick(lang, 'Change your name', 'เปลี่ยนชื่อ')}
      closeLabel={pick(lang, 'Close', 'ปิด')}
      initialFocusRef={inputRef}
      maxWidth={380}
    >
      <RenameForm {...form} inputRef={inputRef} />
    </Modal>
  );
}
