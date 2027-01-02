import type { Language } from '../api';
import { pick } from '../i18n';
import { Icon } from './ui';

/** What the Ghost wrote tonight, in a game without a moderator to read it out. */
export function LetterCard({ letter, lang, className = 'pl-card' }: { letter: string | null | undefined; lang: Language; className?: string }) {
  if (!letter) return null;
  return (
    <section className={`${className} letter-card`}>
      <Icon name="ghost" size={22} />
      <div>
        <h2>{pick(lang, 'A letter from the Ghost', 'จดหมายจากพรายกระซิบ')}</h2>
        <p>“{letter}”</p>
      </div>
    </section>
  );
}
