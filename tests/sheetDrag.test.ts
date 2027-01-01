import { describe, expect, it } from 'vitest';
import { letsGo } from '../src/components/useSheetDrag';

describe('letting go of a sheet', () => {
  it('closes after a good part of its height, or after a flick', () => {
    expect(letsGo(60, 0, 500)).toBe(false);
    expect(letsGo(180, 0, 500)).toBe(true);
    expect(letsGo(40, 0.9, 500)).toBe(true);
    // The same way counts for more on a small sheet.
    expect(letsGo(90, 0, 220)).toBe(true);
  });

  it('stays when it was pushed up or is on its way back', () => {
    expect(letsGo(-80, 0, 300)).toBe(false);
    expect(letsGo(-10, 1, 300)).toBe(false);
    expect(letsGo(120, -0.6, 500)).toBe(false);
  });
});
