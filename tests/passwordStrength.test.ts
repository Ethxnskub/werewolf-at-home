import { describe, expect, it } from 'vitest';
import { strengthOf } from '../src/account/strength';

describe('password strength', () => {
  it('knows what is quickly guessed', () => {
    for (const easy of ['12345678', '87654321', 'abcdefgh', 'qwertyuiop', 'password1', 'aaaaaaaaaaaa', 'abababababab', 'iloveyou22']) expect(strengthOf(easy), easy).toBe(1);
    for (const short of ['', 'a', 'Xk9$q2w']) expect(strengthOf(short), short).toBe(0);
  });

  it('sees through a password made of what others know', () => {
    expect(strengthOf('nut_22 nut_22', ['nut_22', 'nut@gmail.com'])).toBe(1);
    expect(strengthOf('mynutgarden', ['', 'nut@gmail.com'])).toBe(1);
    expect(strengthOf('mynutgarden', ['', ''])).toBe(1);
    // Long enough, it is still fair.
    expect(strengthOf('the nut_22 rides a green bicycle', ['nut_22'])).toBe(2);
  });

  it('prefers length, and counts Thai like any other script', () => {
    expect(strengthOf('kettlewood')).toBe(1);
    expect(strengthOf('correct horse')).toBe(2);
    expect(strengthOf('correct horse battery')).toBe(3);
    expect(strengthOf('Correct horse battery 7')).toBe(4);
    expect(strengthOf('แมวสีส้มนอนบนหลังคา')).toBeGreaterThanOrEqual(3);
  });
});
