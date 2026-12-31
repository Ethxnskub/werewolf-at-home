import type { CSSProperties } from 'react';
import { Icon, type IconName } from './ui';

// After 21st.dev "Tab bar" by @xevrion: a phone tab bar whose pill slides to
// the current tab. Labels stay visible, and a badge says what needs attention.

export type TabBarItem<T extends string> = {
  value: T;
  label: string;
  icon: IconName;
  /** Things waiting for a decision. Zero shows nothing. */
  badge?: number;
  badgeLabel?: string;
};

/** Shown on phones only; wide screens have room for every section at once. */
export function TabBar<T extends string>({
  items,
  value,
  onChange,
  label
}: {
  items: ReadonlyArray<TabBarItem<T>>;
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  const index = Math.max(0, items.findIndex((item) => item.value === value));
  return (
    <nav className="tab-bar" aria-label={label} style={{ '--tab': index, '--tabs': items.length } as CSSProperties}>
      <span className="tab-bar-pill" aria-hidden="true" />
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          aria-current={item.value === value ? 'page' : undefined}
          onClick={() => {
            onChange(item.value);
            window.scrollTo(0, 0);
          }}
        >
          <span className="tab-bar-icon">
            <Icon name={item.icon} size={20} />
            {item.badge ? (
              <span className="tab-bar-badge">
                {item.badge}
                {item.badgeLabel && <span className="sr-only"> {item.badgeLabel}</span>}
              </span>
            ) : null}
          </span>
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
  );
}
