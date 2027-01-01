import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Language, LogEntry } from '../api';
import { pick, roleLabel } from '../i18n';
import { tellStory, type CastMember, type StoryBeat, type StoryChapter, type StoryPerson } from '../story';
import { roleArt } from './RoleCard';
import { Icon, MoonMark } from './ui';

const nameOf = ({ time, round }: StoryChapter, lang: Language) =>
  time === 'night' ? pick(lang, `Night ${round}`, `คืนที่ ${round}`) : pick(lang, `Day ${round}`, `วันที่ ${round}`);

/** The finished game once more, one night and one day at a time. */
export function GameStory({
  log,
  cast,
  lang,
  className = 'pl-card',
  id
}: {
  log: readonly LogEntry[];
  cast: readonly CastMember[];
  lang: Language;
  className?: string;
  /** To be found by, for the row of parts on top of the page. */
  id?: string;
}) {
  const chapters = useMemo(() => tellStory(log, cast, lang), [log, cast, lang]);
  const [at, setAt] = useState(0);
  const stepsRef = useRef<HTMLOListElement>(null);
  const current = Math.min(at, chapters.length - 1);

  // Keeps the chapter in sight in its row, without moving the page.
  useEffect(() => {
    const steps = stepsRef.current;
    const step = steps?.children[current] as HTMLElement | undefined;
    if (steps && step) steps.scrollLeft = step.offsetLeft - (steps.clientWidth - step.offsetWidth) / 2;
  }, [current]);

  const chapter = chapters[current];
  if (!chapter) return null;
  const next = chapters[current + 1];
  const heading = pick(lang, 'Story of the game', 'เรื่องราวของเกมนี้');
  return (
    <section id={id} className={`${className} game-story`} data-time={chapter.time} aria-label={heading}>
      <div className="story-head">
        <h2>{heading}</h2>
        <p className="small muted">{pick(lang, 'What really happened, night by night.', 'เกิดอะไรขึ้นจริง ๆ ในแต่ละคืน')}</p>
      </div>
      <ol className="story-steps" ref={stepsRef}>
        {chapters.map((entry, index) => (
          <li key={entry.id}>
            <button
              type="button"
              className="story-step"
              aria-label={nameOf(entry, lang)}
              aria-current={index === current ? 'step' : undefined}
              onClick={() => setAt(index)}
            >
              <Icon name={entry.time === 'night' ? 'moon' : 'sun'} size={16} />
              {entry.round}
            </button>
          </li>
        ))}
      </ol>
      {/* A new key for each chapter, so that its beats come in one after another again. */}
      <div key={chapter.id} className="story-chapter" role="group" aria-label={nameOf(chapter, lang)}>
        <h3>
          <Icon name={chapter.time === 'night' ? 'moon' : 'sun'} size={20} />
          {nameOf(chapter, lang)}
        </h3>
        <ol className="story-beats">
          {chapter.beats.map((beat, index) => (
            <Beat key={beat.id} beat={beat} order={index} lang={lang} />
          ))}
        </ol>
      </div>
      {chapters.length > 1 && (
        <div className="story-nav">
          <button type="button" className="btn btn-ghost" disabled={current === 0} onClick={() => setAt(current - 1)}>
            <Icon name="arrow-left" size={18} />
            {pick(lang, 'Back', 'ย้อนกลับ')}
          </button>
          <button type="button" className="btn" onClick={() => setAt(next ? current + 1 : 0)}>
            {next ? nameOf(next, lang) : pick(lang, 'From the start', 'ดูตั้งแต่ต้น')}
            <Icon name={next ? 'arrow-right' : 'undo'} size={18} className={next ? 'arrow' : undefined} />
          </button>
        </div>
      )}
    </section>
  );
}

function Beat({ beat, order, lang }: { beat: StoryBeat; order: number; lang: Language }) {
  const { title, actors, targets, outcome, notes, ending } = beat;
  const style = { '--i': order } as CSSProperties;
  if (ending || (actors.length === 0 && targets.length === 0)) {
    return (
      <li className="story-line" data-ending={ending || undefined} style={style}>
        {title}
      </li>
    );
  }
  // The same person twice is someone whose card became another.
  const changed = actors.length === 1 && actors[0]!.id === targets[0]?.id;
  return (
    <li className="story-beat" data-solo={actors.length === 0 || undefined} style={style}>
      <span className="story-cards" aria-hidden="true">
        {actors.length > 0 && <Cards people={actors} />}
        {actors.length > 0 && targets.length > 0 && <Icon name="arrow-right" size={14} />}
        {targets.length > 0 && <Cards people={targets} tone={outcome?.tone} />}
      </span>
      <div className="story-words">
        <strong>{title}</strong>
        {!changed && (
          <span className="story-who">
            {actors.map(({ name }) => name).join(', ')}
            {actors.length > 0 && targets.length > 0 && ' → '}
            {targets.map((target, index) => (
              <span key={target.id}>
                {index > 0 && ', '}
                {target.name}
                {target.roleKey && <span className="muted"> ({roleLabel(target.roleKey, lang)})</span>}
              </span>
            ))}
          </span>
        )}
        {notes.map((note) => (
          <span key={note} className="small muted">
            {note}
          </span>
        ))}
        {outcome && (
          <span className="story-outcome" data-tone={outcome.tone}>
            {outcome.tone !== 'neutral' && <Icon name={outcome.tone === 'danger' ? 'close' : 'shield'} size={14} />}
            {outcome.text}
          </span>
        )}
      </div>
    </li>
  );
}

/** Small role cards, a pack of them fanned out. */
function Cards({ people, tone }: { people: StoryPerson[]; tone?: string }) {
  return (
    <span className="story-fan" data-tone={tone}>
      {people.slice(0, 3).map(({ id, roleKey }) => {
        const art = roleArt(roleKey, 'small');
        return (
          <span key={id} className="story-card">
            {art ? <img src={art} alt="" decoding="async" /> : <MoonMark size={16} />}
          </span>
        );
      })}
    </span>
  );
}
