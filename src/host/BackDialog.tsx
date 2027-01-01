import { useNavigate } from 'react-router-dom';
import type { Language, ModeratorView } from '../api';
import { HoldButton } from '../components/HoldButton';
import { Modal } from '../components/Modal';
import { Icon } from '../components/ui';
import { pick } from '../i18n';

/** The two ways out of a game: to the room's own lobby, or to the list of rooms. */
export function BackDialog({
  open,
  phase,
  lang,
  onLobby,
  onClose
}: {
  open: boolean;
  phase: ModeratorView['phase'];
  lang: Language;
  onLobby: () => void;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const running = phase !== 'ENDED';
  const toLobby = () => {
    onClose();
    onLobby();
  };
  const lobby = (
    <>
      <Icon name="users" size={22} />
      <span>
        <strong>{pick(lang, 'The lobby', 'ห้องรอ')}</strong>
        <span className="small muted">
          {pick(lang, 'Players, roles and settings. Everyone keeps their seat.', 'ผู้เล่น บทบาท และการตั้งค่า ทุกคนยังอยู่ที่นั่งเดิม')}
        </span>
        {running && (
          <span className="small back-warning">
            {pick(
              lang,
              'This ends the game now. All players come back with you, and it will not count.',
              'เกมนี้จะจบทันที ผู้เล่นทุกคนจะกลับมาพร้อมคุณ และไม่นับคะแนน'
            )}
          </span>
        )}
      </span>
    </>
  );
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={pick(lang, 'Go back to', 'กลับไปที่')}
      closeLabel={pick(lang, 'Close', 'ปิด')}
      maxWidth={440}
    >
      <div className="back-choices">
        {running ? (
          <div className="back-choice">
            {lobby}
            <HoldButton className="btn-danger" icon="users" label={pick(lang, 'Hold to end the game', 'กดค้างเพื่อจบเกม')} lang={lang} onConfirm={toLobby} />
          </div>
        ) : (
          <button type="button" className="back-choice" onClick={toLobby}>
            {lobby}
          </button>
        )}
        <button type="button" className="back-choice" onClick={() => navigate('/host')}>
          <Icon name="list" size={22} />
          <span>
            <strong>{pick(lang, 'The dashboard', 'แดชบอร์ด')}</strong>
            <span className="small muted">
              {running
                ? pick(lang, 'Your rooms. The game goes on.', 'ห้องทั้งหมดของคุณ เกมยังเล่นต่อ')
                : pick(lang, 'Your rooms. This one stays open.', 'ห้องทั้งหมดของคุณ ห้องนี้ยังเปิดอยู่')}
            </span>
          </span>
        </button>
      </div>
    </Modal>
  );
}
