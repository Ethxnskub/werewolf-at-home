import type { Language } from '../api';
import { pick } from '../i18n';
import { setSoundOn, useSoundOn } from '../sound';
import { Icon } from './ui';

/** Game sounds on this device. Voice chat has its own switch. */
export function SoundToggle({ lang }: { lang: Language }) {
  const on = useSoundOn();
  const label = on ? pick(lang, 'Turn game sounds off', 'ปิดเสียงเกม') : pick(lang, 'Turn game sounds on', 'เปิดเสียงเกม');
  return (
    <button type="button" className="sound-toggle" data-on={on || undefined} aria-label={label} title={label} onClick={() => setSoundOn(!on)}>
      <Icon name={on ? 'sound' : 'sound-off'} size={18} />
    </button>
  );
}
