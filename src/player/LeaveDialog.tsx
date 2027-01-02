import { useRef } from 'react';
import type { Language } from '../api';
import { pick } from '../i18n';
import { Modal } from '../components/Modal';

/** What leaving costs: in the lobby only the seat, and for someone alive in a game also their part in it. */
function costOf(stage: LeaveStage, lang: Language): string {
  switch (stage) {
    case 'lobby':
      return pick(lang, 'You give up your seat. You can join again with the room code.', 'คุณจะสละที่นั่ง และเข้าใหม่ได้ด้วยรหัสห้อง');
    case 'alive':
      return pick(
        lang,
        'You are out of this game, and it goes on without you. You can only come back to watch, until the next game.',
        'คุณจะออกจากเกมนี้ทันที และเกมจะดำเนินต่อโดยไม่มีคุณ กลับมาได้แค่รับชมจนกว่าจะเริ่มเกมถัดไป'
      );
    case 'done':
      return pick(
        lang,
        'You give up your seat. Come back to watch, and the moderator can add you to the next game.',
        'คุณจะสละที่นั่ง กลับมารับชมได้ และผู้ดำเนินเกมเพิ่มคุณในเกมถัดไปได้'
      );
  }
}

/** Where in the game someone is when they want to go. `done` is for the dead and for the last page. */
export type LeaveStage = 'lobby' | 'alive' | 'done';

/** Asks before the seat is given up. */
export function LeaveDialog({
  open,
  code,
  stage,
  lang,
  onStay,
  onLeave
}: {
  open: boolean;
  code: string;
  stage: LeaveStage;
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
      description={costOf(stage, lang)}
      closeLabel={pick(lang, 'Close', 'ปิด')}
      initialFocusRef={stayRef}
      showClose={false}
      footer={
        <div className="leave-dialog-actions">
          <button ref={stayRef} type="button" className="btn btn-lg" onClick={onStay}>
            {stage === 'alive' ? pick(lang, 'Stay in the game', 'อยู่ในเกมต่อ') : pick(lang, 'Stay', 'อยู่ต่อ')}
          </button>
          <button type="button" className="btn btn-danger btn-lg" onClick={onLeave}>
            {pick(lang, 'Leave', 'ออก')}
          </button>
        </div>
      }
    />
  );
}
