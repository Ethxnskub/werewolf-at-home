import type { Language } from '../api';
import { pick } from '../i18n';
import { kickNotice } from './helpers';

/** Takes the place of a player's other buttons while the moderator confirms a kick. */
export function KickConfirm({
  name,
  lang,
  onCancel,
  onKick
}: {
  name: string;
  lang: Language;
  onCancel: () => void;
  onKick: () => void;
}) {
  return (
    <span className="kick-choice">
      <button type="button" className="btn btn-sm" onClick={onCancel}>
        {pick(lang, 'Cancel', 'ยกเลิก')}
      </button>
      <button type="button" className="btn btn-sm btn-danger" aria-label={kickNotice(lang, true, name)} onClick={onKick}>
        {pick(lang, 'Kick', 'เตะออก')}
      </button>
    </span>
  );
}
