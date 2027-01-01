import { useEffect, useRef, useState } from 'react';
import type { Language } from '../api';
import { pick } from '../i18n';
import { prefersReducedMotion } from './motion';

// After 21st.dev "Scroll Spy" by @ddoemonn (id 23554): the parts of a long page in one row
// that stays on top, and marks the part that is being read.

export interface PageSection {
  /** Of the element on the page. One that is not there is left out. */
  id: string;
  label: string;
}

/** What everyone finds after a game: players, watchers and the moderator. */
export const endSections = (lang: Language): PageSection[] => [
  { id: 'end-cards', label: pick(lang, 'Who was who', 'ใครเป็นใคร') },
  { id: 'end-story', label: pick(lang, 'Story', 'เรื่องราว') },
  { id: 'end-awards', label: pick(lang, 'Awards', 'รางวัล') },
  { id: 'end-next', label: pick(lang, 'Next game', 'เกมถัดไป') },
  { id: 'end-chat', label: pick(lang, 'Chat', 'แชท') }
];

/** A part counts as the current one once it has come up to here. */
const LINE = 130;

export function SectionNav({ sections, label }: { sections: PageSection[]; label: string }) {
  const navRef = useRef<HTMLElement>(null);
  const [present, setPresent] = useState('');
  const [current, setCurrent] = useState('');
  /** Until then the page is on its way to the part that was asked for. */
  const travelling = useRef(0);
  const shown = sections.filter(({ id }) => present.split(' ').includes(id));

  // Some parts come later, or have nothing to show in this game.
  useEffect(() => {
    setPresent(
      sections
        .filter(({ id }) => document.getElementById(id))
        .map(({ id }) => id)
        .join(' ')
    );
  }, [sections]);

  useEffect(() => {
    const ids = present.split(' ').filter(Boolean);
    let frame = 0;
    const look = () => {
      frame = 0;
      if (Date.now() < travelling.current) return;
      const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      const passed = ids.filter((id) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= LINE);
      setCurrent((atEnd && window.scrollY > 0 ? ids.at(-1) : passed.at(-1)) ?? '');
    };
    const onScroll = () => {
      frame ||= window.requestAnimationFrame(look);
    };
    look();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.cancelAnimationFrame(frame);
    };
  }, [present]);

  // On a narrow screen the row is longer than the page is wide.
  useEffect(() => {
    const row = navRef.current;
    const button = row?.querySelector<HTMLElement>('[aria-current]');
    if (row && button) row.scrollTo({ left: button.offsetLeft - (row.clientWidth - button.offsetWidth) / 2, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [current]);

  if (shown.length < 3) return null;
  const go = (id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    const still = prefersReducedMotion();
    travelling.current = still ? 0 : Date.now() + 900;
    setCurrent(id);
    target.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
    // So that a keyboard and a screen reader go on from there.
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
  };
  return (
    <nav className="section-nav" aria-label={label} ref={navRef}>
      {shown.map(({ id, label: name }) => (
        <button key={id} type="button" aria-current={current === id || undefined} onClick={() => go(id)}>
          {name}
        </button>
      ))}
    </nav>
  );
}
