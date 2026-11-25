const replacements = new Map([
  ['teh', 'the'],
  ['temprature', 'temperature'],
  ['recieve', 'receive'],
  ['effeciency', 'efficiency'],
  ['experiemnt', 'experiment'],
]);

type WordLookup = { candidate(word: string): unknown };
export type Correction = Readonly<{ start: number; end: number; original: string; replacement: string }>;

/** A narrow allowlist with conservative boundaries for prose. */
export function correctionAt(
  value: string, caret: number, delimiter: string, vocabulary: WordLookup, protectedWords: ReadonlySet<string>,
): Correction | null {
  if (caret !== value.length || ![' ', ','].includes(delimiter) || value[caret - 1] !== delimiter) return null;
  const lineStart = value.lastIndexOf('\n', caret - 1) + 1;
  const line = value.slice(lineStart, caret - 1);
  if (/[<>=@_/\\`{}\[\]+*|:$^%\u00d7\u00f7\u2211\u221a\u2260]/u.test(line)) return null;
  const original = line.match(/(?:^|\s)([a-z]+)$/i)?.[1];
  if (!original) return null;
  const lower = original.toLowerCase();
  const target = replacements.get(lower);
  if (!target || protectedWords.has(lower) || vocabulary.candidate(lower)) return null;
  const title = lower[0]!.toUpperCase() + lower.slice(1);
  // Title case can be a proper name. Only consider it at the start of a line.
  if (original === title && (original.length <= 3 || line.trimStart() !== original)) return null;
  const replacement = original === lower ? target
    : original === title ? target[0]!.toUpperCase() + target.slice(1) : null;
  return replacement ? { start: caret - 1 - original.length, end: caret - 1, original, replacement } : null;
}
