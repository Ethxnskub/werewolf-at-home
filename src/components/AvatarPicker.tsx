import { useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import type { Language } from '../api';
import { shrinkPicture, UnreadablePicture } from '../avatar';
import { pick } from '../i18n';
import { initials } from './Avatar';
import { CameraDialog, canShowCamera } from './CameraDialog';
import { Icon } from './ui';

/** Take, choose or remove your own picture. */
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
  const galleryRef = useRef<HTMLInputElement>(null);
  const appRef = useRef<HTMLInputElement>(null);
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (next: () => Promise<string | null>, failure: string) => {
    setBusy(true);
    setError('');
    try {
      await onChange(await next());
    } catch (reason) {
      setError(
        reason instanceof UnreadablePicture
          ? pick(
              lang,
              'Your browser cannot open that picture. Take a new photo here, or choose another one.',
              'เบราว์เซอร์เปิดรูปนี้ไม่ได้ ลองถ่ายรูปใหม่ที่นี่หรือเลือกรูปอื่น'
            )
          : failure
      );
    }
    setBusy(false);
  };
  const save = (next: () => Promise<string | null>) =>
    void run(next, pick(lang, 'Your picture was not saved. Try again.', 'บันทึกรูปไม่สำเร็จ ลองอีกครั้ง'));
  const fromFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Picking the same file again should count as a change.
    event.target.value = '';
    if (file) save(() => shrinkPicture(file));
  };
  const openCamera = () => {
    setError('');
    if (canShowCamera()) setCamera(true);
    else appRef.current?.click();
  };

  return (
    <div className="avatar-picker">
      <button type="button" className="avatar-face" data-busy={busy || undefined} disabled={busy} tabIndex={-1} aria-hidden="true" onClick={openCamera}>
        {picture ? <img className="photo" src={picture} alt="" /> : name.trim() ? initials(name) : <Icon name="camera" size={22} />}
        <span className="avatar-badge">
          <Icon name="camera" size={13} />
        </span>
      </button>
      <div className="avatar-copy">
        {children}
        <input ref={galleryRef} type="file" accept="image/*" hidden data-source="gallery" onChange={fromFile} />
        <input ref={appRef} type="file" accept="image/*" capture="user" hidden data-source="camera-app" onChange={fromFile} />
        <div className="avatar-actions">
          <button type="button" className="btn btn-sm" disabled={busy} onClick={openCamera}>
            <Icon name="camera" size={16} />
            {busy ? pick(lang, 'Saving…', 'กำลังบันทึก…') : pick(lang, 'Take a photo', 'ถ่ายรูป')}
          </button>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => galleryRef.current?.click()}>
            {pick(lang, 'Choose a picture', 'เลือกรูป')}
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
      {camera && (
        <CameraDialog
          lang={lang}
          onClose={() => setCamera(false)}
          onPhoto={(photo) => {
            setCamera(false);
            save(() => Promise.resolve(photo));
          }}
          onUseApp={() => {
            setCamera(false);
            appRef.current?.click();
          }}
        />
      )}
    </div>
  );
}
