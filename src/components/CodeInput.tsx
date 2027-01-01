import { useRef, useState, type ClipboardEvent, type MouseEvent, type SyntheticEvent } from 'react';

// Adapted from 21st.dev "OTP Input" by @osagi: cells drawn over one real field,
// so typing, paste, the numeric keyboard and screen readers behave as usual.
// Motion runs on CSS instead of motion/react.

const digitsOf = (value: string, length: number) => value.replace(/\D/g, '').slice(0, length);

export function CodeInput({
  id,
  length,
  value,
  onChange,
  onComplete,
  invalid = false,
  describedBy,
  autoComplete = 'off'
}: {
  id: string;
  length: number;
  value: string;
  onChange: (value: string) => void;
  /** Runs when an edit fills the last empty cell. */
  onComplete?: () => void;
  invalid?: boolean;
  describedBy?: string;
  /** `one-time-code` lets a phone offer the code it has just received. */
  autoComplete?: string;
}) {
  const cellsRef = useRef<HTMLSpanElement>(null);
  const [focused, setFocused] = useState(false);
  const [caret, setCaret] = useState(value.length);
  const active = Math.min(caret, length - 1);

  const update = (raw: string) => {
    const next = digitsOf(raw, length);
    if (next === value) return;
    onChange(next);
    if (next.length === length && value.length < length) onComplete?.();
  };

  const follow = (event: SyntheticEvent<HTMLInputElement>) => {
    setCaret(event.currentTarget.selectionStart ?? event.currentTarget.value.length);
  };

  /** Tapping a filled cell selects its digit, so the next key replaces it. */
  const selectCell = (event: MouseEvent<HTMLInputElement>) => {
    const cells = Array.from(cellsRef.current?.children ?? []);
    const field = event.currentTarget;
    const hit = cells.findIndex((cell) => event.clientX <= cell.getBoundingClientRect().right);
    const index = hit < 0 ? cells.length - 1 : hit;
    if (index < field.value.length) field.setSelectionRange(index, index + 1);
    else field.setSelectionRange(field.value.length, field.value.length);
    setCaret(field.selectionStart ?? field.value.length);
  };

  /** A whole code replaces what was typed, wherever the caret stood. */
  const paste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = digitsOf(event.clipboardData.getData('text'), length);
    if (pasted.length !== length) return;
    event.preventDefault();
    update(pasted);
  };

  return (
    <span className="code-input" data-invalid={invalid || undefined}>
      <span className="code-cells" ref={cellsRef} aria-hidden="true">
        {Array.from({ length }, (_, index) => (
          <span
            key={index}
            className="code-cell"
            data-active={(focused && index === active) || undefined}
            data-filled={Boolean(value[index]) || undefined}
          >
            {value[index] ?? ''}
          </span>
        ))}
      </span>
      <input
        id={id}
        className="code-field"
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        enterKeyHint="next"
        autoComplete={autoComplete}
        maxLength={length}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        value={value}
        onChange={(event) => {
          update(event.target.value);
          follow(event);
        }}
        onPaste={paste}
        onSelect={follow}
        onClick={selectCell}
        onFocus={(event) => {
          setFocused(true);
          follow(event);
        }}
        onBlur={() => setFocused(false)}
      />
    </span>
  );
}
