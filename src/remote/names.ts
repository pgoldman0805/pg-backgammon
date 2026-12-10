/**
 * Display-name rules, shared by the room (which stores names) and the client
 * (which shows and persists them). A name is cosmetic: it carries no identity
 * or authority, so the rules only keep it printable and short.
 */

import { MAX_NAME_LENGTH } from './protocol';

/** Emoji sequences (families, flags with skin tones) are joined with it. */
const ZERO_WIDTH_JOINER = 0x200d;

/**
 * Printable: no control characters (Cc) and no format characters (Cf: bidi
 * overrides and isolates, zero-width spaces, soft hyphens, the byte order
 * mark), which are invisible or rearrange the text around them. The
 * zero-width joiner is the one Cf kept, for emoji sequences.
 */
function printable(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return code === ZERO_WIDTH_JOINER || !/[\p{Cc}\p{Cf}]/u.test(char);
}

/** The cleaned name, or null when nothing usable remains. */
export function sanitizeName(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const visible = Array.from(raw).filter(printable).join('');
  // Cut on code points, so a surrogate pair is never split in two.
  const cleaned = Array.from(visible.replace(/\s+/g, ' ').trim())
    .slice(0, MAX_NAME_LENGTH)
    .join('')
    .trim();
  return cleaned === '' ? null : cleaned;
}
