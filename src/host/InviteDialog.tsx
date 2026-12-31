import { useEffect, useRef, useState } from 'react';
import type { Language, ModeratorView } from '../api';
import { copyText } from '../clipboard';
import { pick } from '../i18n';
import { Modal } from '../components/Modal';
import { Icon, QrCode } from '../components/ui';
import { joinUrlFor } from './helpers';

// After 21st.dev "QR Code Share Dialog" by @bucharitesh: a code big enough to
// scan across the table, the link to copy, and the phone's own share menu.

export function InviteDialog({
  open,
  code,
  phase,
  lang,
  onClose
}: {
  open: boolean;
  code: string;
  phase: ModeratorView['phase'];
  lang: Language;
  onClose: () => void;
}) {
  const url = joinUrlFor(code);
  const shareRef = useRef<HTMLButtonElement>(null);
  const [copied, setCopied] = useState<'link' | 'code' | null>(null);
  const [failed, setFailed] = useState(false);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const running = phase !== 'LOBBY' && phase !== 'ENDED';

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 2200);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = async (text: string, what: 'link' | 'code') => {
    const ok = await copyText(text);
    setFailed(!ok);
    if (ok) setCopied(what);
  };

  const share = async () => {
    try {
      await navigator.share({
        title: 'Moonlit Village',
        text: pick(lang, `Join room ${code}`, `เข้าร่วมห้อง ${code}`),
        url
      });
    } catch (err) {
      // Closing the share menu is not a failure.
      if (!(err instanceof DOMException && err.name === 'AbortError')) void copy(url, 'link');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={pick(lang, 'Invite players', 'ชวนผู้เล่น')}
      description={
        running
          ? pick(
              lang,
              'The game has started, so anyone who joins now watches until the next one.',
              'เกมเริ่มแล้ว ผู้ที่เข้ามาตอนนี้จะรับชมจนกว่าจะเริ่มเกมถัดไป'
            )
          : pick(lang, 'Hold this up for the table to scan.', 'ยกหน้าจอนี้ให้ทุกคนสแกน')
      }
      closeLabel={pick(lang, 'Close', 'ปิด')}
      initialFocusRef={shareRef}
      maxHeight="calc(100dvh - 32px)"
      className="invite-dialog"
    >
      <div className="invite-qr">
        <QrCode
          value={url}
          size={300}
          label={pick(lang, `QR code to join room ${code}`, `คิวอาร์โค้ดเข้าห้อง ${code}`)}
        />
      </div>
      <p className="invite-code">
        <span className="muted small">{pick(lang, 'or type the room code', 'หรือกรอกรหัสห้อง')}</span>
        <strong aria-label={code.split('').join(' ')}>
          {code.slice(0, 3)} {code.slice(3)}
        </strong>
      </p>
      <div className="invite-actions">
        {canShare && (
          <button ref={shareRef} type="button" className="btn btn-primary btn-lg" onClick={() => void share()}>
            <Icon name="share" size={18} />
            {pick(lang, 'Share', 'แชร์')}
          </button>
        )}
        <button
          ref={canShare ? undefined : shareRef}
          type="button"
          className={`btn btn-lg ${canShare ? '' : 'btn-primary'}`}
          onClick={() => void copy(url, 'link')}
        >
          <Icon name={copied === 'link' ? 'check' : 'link'} size={18} />
          {copied === 'link' ? pick(lang, 'Link copied', 'คัดลอกลิงก์แล้ว') : pick(lang, 'Copy link', 'คัดลอกลิงก์')}
        </button>
        <button type="button" className="btn btn-lg" onClick={() => void copy(code, 'code')}>
          <Icon name={copied === 'code' ? 'check' : 'copy'} size={18} />
          {copied === 'code' ? pick(lang, 'Code copied', 'คัดลอกรหัสแล้ว') : pick(lang, 'Copy code', 'คัดลอกรหัส')}
        </button>
      </div>
      {failed && (
        <p className="field-error" role="alert">
          {pick(lang, 'Your browser blocked copying. Select this link instead:', 'เบราว์เซอร์บล็อกการคัดลอก เลือกลิงก์นี้แทน:')}{' '}
          <span className="invite-url">{url}</span>
        </p>
      )}
    </Modal>
  );
}
