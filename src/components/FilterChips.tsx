// Adapted from 21st.dev "Role Filter Chips" by @cnippet-dev: toggle buttons
// that each carry a count, so an empty filter is visible before it is chosen.

export type FilterChip<T extends string> = { value: T; label: string; count: number };

export function FilterChips<T extends string>({
  chips,
  value,
  onChange,
  label
}: {
  chips: ReadonlyArray<FilterChip<T>>;
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="nw-roster-filters">
      {chips.map((chip) => (
        <button
          key={chip.value}
          type="button"
          className="nw-roster-chip"
          aria-pressed={value === chip.value}
          onClick={() => onChange(chip.value)}
        >
          {chip.label}
          <span className="nw-roster-count">{chip.count}</span>
        </button>
      ))}
    </div>
  );
}
