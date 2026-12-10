/**
 * Display-name rules, shared by the room (which stores names) and the client
 * (which shows and persists them). A name is cosmetic: it carries no identity
 * or authority, so the rules only keep it printable and short.
 */

import { MAX_NAME_LENGTH } from './protocol';

/**
 * The two format characters a name may keep: the zero-width joiner (emoji
 * sequences such as families are joined with it) and the zero-width
 * non-joiner (Persian and Indic names shape around it). Alone they show
 * nothing, so a name made only of them is empty.
 */
const JOINERS = new Set([0x200c, 0x200d]);
const JOINERS_RE = /[\u200C\u200D]/g;

/**
 * Printable: no control characters (Cc) and no format characters (Cf: bidi
 * overrides and isolates, zero-width spaces, soft hyphens, the byte order
 * mark), which are invisible or rearrange the text around them, except the
 * two joiners above.
 */
function printable(char: string): boolean {
  return JOINERS.has(char.codePointAt(0) ?? 0) || !/[\p{Cc}\p{Cf}]/u.test(char);
}

/** The cleaned name, or null when nothing usable remains. */
export function sanitizeName(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  // Whitespace first: a tab or newline (both Cc) still separates two words.
  const visible = Array.from(raw.replace(/\s+/g, ' '))
    .filter(printable)
    .join('');
  // Cut on code points, so a surrogate pair is never split in two.
  const cleaned = Array.from(visible.trim())
    .slice(0, MAX_NAME_LENGTH)
    .join('')
    .trim();
  return cleaned.replace(JOINERS_RE, '').trim() === '' ? null : cleaned;
}
