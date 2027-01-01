import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { TalkRing } from '../voice/speaking';
import { Icon } from './ui';

// Ported from 21st.dev "Radio Card" by @mahmoudilyan (MIT).
// Rebuilt on native buttons with radio/checkbox semantics so the app keeps
// its own tokens and needs no new dependencies.

export type RadioCardOption = {
  id: string;
  label: string;
  description?: string;
  icon?: ReactNode;
  addon?: ReactNode;
};

type RadioCardsProps = {
  options: RadioCardOption[];
  value: string[];
  onChange: (id: string) => void;
  label: string;
  multiple?: boolean;
  disabled?: boolean;
  className?: string;
};

export function RadioCards({
  options,
  value,
  onChange,
  label,
  multiple = false,
  disabled = false,
  className
}: RadioCardsProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const hasChecked = options.some((option) => value.includes(option.id));

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (multiple) return;
    const count = options.length;
    let next = -1;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (index + 1) % count;
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (index - 1 + count) % count;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = count - 1;
    if (next < 0) return;
    event.preventDefault();
    const target = options[next];
    if (!disabled && !value.includes(target.id)) onChange(target.id);
    refs.current[next]?.focus();
  };

  return (
    <div
      role={multiple ? 'group' : 'radiogroup'}
      aria-label={label}
      className={className ? `nw-radio-group ${className}` : 'nw-radio-group'}
    >
      {options.map((option, index) => {
        const checked = value.includes(option.id);
        const tabIndex = multiple || checked || (!hasChecked && index === 0) ? 0 : -1;
        return (
          <button
            key={option.id}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role={multiple ? 'checkbox' : 'radio'}
            aria-checked={checked}
            tabIndex={disabled ? -1 : tabIndex}
            disabled={disabled}
            className="nw-radio-card"
            onClick={() => onChange(option.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            <TalkRing id={option.id} />
            {option.icon != null && (
              <span className="nw-radio-icon" aria-hidden="true">
                {option.icon}
              </span>
            )}
            <span className="nw-radio-text">
              <span className="nw-radio-label">{option.label}</span>
              {option.description && <span className="nw-radio-desc">{option.description}</span>}
              {option.addon && <span className="nw-radio-addon">{option.addon}</span>}
            </span>
            <span
              className={multiple ? 'nw-radio-indicator nw-radio-indicator--check' : 'nw-radio-indicator'}
              aria-hidden="true"
            >
              {multiple ? <Icon name="check" size={14} /> : <span className="nw-radio-dot" />}
            </span>
          </button>
        );
      })}
    </div>
  );
}
