import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Language, ModeratorView } from '../api';
import { Icon } from '../components/ui';
import { pick } from '../i18n';
import { PhaseTrack } from './PhaseTrack';

function Bar({
  children,
  lang,
  actions,
  track,
  onBack
}: {
  children: ReactNode;
  lang: Language;
  actions?: ReactNode;
  track?: ReactNode;
  /** During a game there are two ways back, so that asks which. */
  onBack?: () => void;
}) {
  const navigate = useNavigate();
  return (
    <div className="room-bar">
      <div className="room-bar-main">{children}</div>
      {track}
      <div className="room-bar-actions">
        <button
          type="button"
          className="btn btn-ghost"
          title={onBack ? pick(lang, 'Go back', 'ย้อนกลับไปหน้าก่อน') : pick(lang, 'Back to dashboard', 'กลับแดชบอร์ด')}
          aria-haspopup={onBack && 'dialog'}
          onClick={onBack ?? (() => navigate('/host'))}
        >
          <Icon name="arrow-left" size={16} />
          <span className="room-bar-back">{onBack ? pick(lang, 'Lobby', 'ห้องรอ') : pick(lang, 'Dashboard', 'แดชบอร์ด')}</span>
        </button>
        {actions}
      </div>
    </div>
  );
}

/** Until the room has answered: its code, and the way back. */
export function WaitingRoomBar({ code, lang }: { code: string; lang: Language }) {
  return (
    <Bar lang={lang}>
      <div className="room-code-block">
        <span className="room-code-label">{pick(lang, 'Room code', 'รหัสห้อง')}</span>
        <span className="room-code-value">{code}</span>
      </div>
    </Bar>
  );
}

// On a phone each button says what it does below its icon, after 21st.dev "Toolbar" by
// @cnippet-dev (id 19515).

/** Always on top of the console: the code, where the game is, and the big steps back or out. */
export function RoomBar({
  view: { roomCode: code, phase, round },
  lang,
  askingToLeave,
  onInvite,
  onBack,
  onUndo,
  onLeave
}: {
  view: ModeratorView;
  lang: Language;
  askingToLeave: boolean;
  onInvite: () => void;
  /** Missing in the lobby, from where the only way back is the dashboard. */
  onBack?: () => void;
  /** Missing when there is nothing to undo. */
  onUndo?: () => void;
  onLeave: () => void;
}) {
  return (
    <Bar
      lang={lang}
      onBack={onBack}
      track={<PhaseTrack phase={phase} round={round} lang={lang} />}
      actions={
        <>
          {onUndo && (
            <button
              type="button"
              className="btn btn-ghost"
              title={pick(lang, 'Go back one step, on every screen', 'ย้อนกลับหนึ่งขั้นตอนในทุกหน้าจอ')}
              onClick={onUndo}
            >
              <Icon name="undo" size={16} />
              <span className="room-bar-back">{pick(lang, 'Undo', 'ย้อนกลับ')}</span>
            </button>
          )}
          <button
            type="button"
            className={askingToLeave ? 'btn btn-danger' : 'btn btn-ghost'}
            title={pick(lang, 'Leave room', 'ออกจากห้อง')}
            aria-label={askingToLeave ? undefined : pick(lang, 'Leave room', 'ออกจากห้อง')}
            onClick={onLeave}
          >
            {askingToLeave ? (
              pick(lang, 'Confirm?', 'ยืนยัน?')
            ) : (
              <>
                <Icon name="leave" size={16} />
                <span className="room-bar-back">
                  {pick(lang, 'Leave', 'ออก')}
                  <span className="room-bar-more">{pick(lang, ' room', 'จากห้อง')}</span>
                </span>
              </>
            )}
          </button>
        </>
      }
    >
      <button
        type="button"
        className="room-code-block room-code-button"
        aria-haspopup="dialog"
        title={pick(lang, 'Show the invite', 'แสดงคำเชิญ')}
        onClick={onInvite}
      >
        <span className="room-code-label">{pick(lang, 'Room code', 'รหัสห้อง')}</span>
        <span className="room-code-value">
          {code}
          <Icon name="qr" size={18} />
        </span>
      </button>
    </Bar>
  );
}
