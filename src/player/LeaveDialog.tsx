import { useRef } from 'react';
import type { Language } from '../api';
import { pick } from '../i18n';
import { Modal } from '../components/Modal';

/** Leaving the lobby gives the seat up. During a game it only forgets this phone's seat, and the moderator can give it back. */
export function LeaveDialog({
  open,
  code,
  inLobby,
  lang,
  onStay,
  onLeave
}: {
  open: boolean;
  code: string;
  inLobby: boolean;
  lang: Language;
  onStay: () => void;
  onLeave: () => void;
}) {
  const stayRef = useRef<HTMLButtonElement>(null);
  return (
    <Modal
      open={open}
      onClose={onStay}
      title={pick(lang, `Leave room ${code}?`, `ออกจากห้อง ${code}?`)}
      description={
        inLobby
          ? pick(lang, 'You give up your seat. You can join again with the room code.', 'คุณจะสละที่นั่ง และเข้าใหม่ได้ด้วยรหัสห้อง')
          : pick(
              lang,
              'To come back, enter the same name and wait for the moderator to let you in.',
              'หากต้องการกลับมา ให้กรอกชื่อเดิมและรอผู้ดำเนินเกมอนุมัติ'
            )
      }
      closeLabel={pick(lang, 'Close', 'ปิด')}
      initialFocusRef={stayRef}
      showClose={false}
      footer={
        <div className="leave-dialog-actions">
          <button ref={stayRef} type="button" className="btn btn-lg" onClick={onStay}>
            {inLobby ? pick(lang, 'Stay', 'อยู่ต่อ') : pick(lang, 'Stay in the game', 'อยู่ในเกมต่อ')}
          </button>
          <button type="button" className="btn btn-danger btn-lg" onClick={onLeave}>
            {pick(lang, 'Leave', 'ออก')}
          </button>
        </div>
      }
    />
  );
}
