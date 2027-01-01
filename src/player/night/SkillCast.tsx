import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { prefersReducedMotion } from '../../components/motion';

const CAST_MS = 1050;

/** Plays a burst of light after a power was used. `tone` is the kind of night step, for its colour. */
export function useSkillCast(): { layer: ReactNode; castSkill: (tone: string) => void } {
  const [cast, setCast] = useState<{ tone: string; key: number } | null>(null);
  useEffect(() => {
    if (!cast) return;
    const timer = window.setTimeout(() => setCast(null), CAST_MS);
    return () => window.clearTimeout(timer);
  }, [cast]);
  const castSkill = useCallback((tone: string) => {
    if (!prefersReducedMotion()) setCast({ tone, key: Date.now() });
  }, []);
  const layer = cast && (
    <div className="skill-cast-layer" key={cast.key} data-skill={cast.tone} aria-hidden="true">
      <span className="skill-ring" />
      <span className="skill-ring skill-ring-2" />
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className="skill-spark" style={{ '--i': i } as CSSProperties} />
      ))}
    </div>
  );
  return { layer, castSkill };
}
