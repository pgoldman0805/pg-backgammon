/** Tests for the display-name rules shared by the room and the client. */

import { sanitizeName } from './names';
import { MAX_NAME_LENGTH } from './protocol';

describe('sanitizeName', () => {
  it.each([
    ['Alice', 'Alice'],
    ['  Alice  ', 'Alice'],
    ['Alice   B', 'Alice B'],
    ['Al\u0000ice\n', 'Alice'],
  ])('cleans %j to %j', (raw, expected) => {
    expect(sanitizeName(raw)).toBe(expected);
  });

  it.each([[''], ['   '], [42], [null], [undefined], [{}]])(
    'rejects %j',
    (raw) => {
      expect(sanitizeName(raw)).toBeNull();
    },
  );

  it.each([
    ['bidi override', 'Al\u202Eice', 'Alice'],
    ['bidi isolate', 'Al\u2067ice\u2069', 'Alice'],
    ['zero-width space', 'Al\u200Bice', 'Alice'],
    ['soft hyphen', 'Al\u00ADice', 'Alice'],
    ['byte order mark', '\uFEFFAlice', 'Alice'],
  ])('strips a %s', (_label, raw, expected) => {
    expect(sanitizeName(raw)).toBe(expected);
  });

  it('keeps emoji sequences joined with a zero-width joiner', () => {
    expect(sanitizeName('\u{1F468}\u200D\u{1F469}\u200D\u{1F467}')).toBe(
      '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}',
    );
  });

  it('rejects a name made only of invisible characters', () => {
    expect(sanitizeName('\u200B\u200B\u202E')).toBeNull();
  });

  it('cuts on code points, never inside a surrogate pair', () => {
    const grin = '\u{1F600}';
    expect(sanitizeName(grin.repeat(MAX_NAME_LENGTH + 3))).toBe(
      grin.repeat(MAX_NAME_LENGTH),
    );
  });

  it('truncates to the maximum length', () => {
    expect(sanitizeName('x'.repeat(MAX_NAME_LENGTH + 10))).toBe(
      'x'.repeat(MAX_NAME_LENGTH),
    );
  });
});
