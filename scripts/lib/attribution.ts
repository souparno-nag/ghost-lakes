// Attribution check (Requirements 12.2, 12.3). Pure: no IO.
// The IO layer reads ATTRIBUTION_PATH and passes its text, or null when the file is missing.
//
// Matching rule. An entry counts as listed when it appears in the raw Markdown text as a whole
// entry:
// - Overlay ids match case-sensitively. `blr-1914` is an identifier, so `BLR-1914` is a
//   different string and does not count.
// - Source titles match case-insensitively (Unicode case folding), because a Markdown heading or
//   table may capitalise a title differently from the city config. Runs of whitespace in the
//   title match any run of whitespace in the text, so a title that Markdown wraps across lines
//   (newline plus indentation) still counts. Leading and trailing whitespace in the title is
//   ignored.
// - Whole-entry boundaries apply to both: the character just before and just after the match
//   must not be a letter, combining mark, digit, `_` or `-`. So `blr-1914` does not match inside
//   `blr-19145`, `xblr-1914`, `blr-1914-v2` or the file name `oldmap-blr-1914.jpg`, while it does
//   match in `` `blr-1914` ``, `(blr-1914)`, `blr-1914.` at the end of a sentence and
//   `/blr-1914/` in a URL.
// The text is not rendered first, so markup inside an entry (`blr\-1914`, `**BBMP** drains`,
// `&amp;`) stops it matching. Write each id and title in plain text; wrapping the whole entry
// in markup such as backticks, bold or a link is fine.

import { error, type Issue } from './result.ts'

/** Repo-relative path of the Attribution_File (glossary). */
export const ATTRIBUTION_PATH = 'docs/ATTRIBUTION.md'

/**
 * Checks that the Attribution_File credits every layer the build uses.
 *
 * - `text === null` (the file does not exist): one Validation_Error, rule 12.3, naming `path`.
 *   Entries are not checked, since there is nothing to check them against.
 * - Otherwise: one Validation_Error, rule 12.2, for each Available_Overlay id in
 *   `availableOverlayIds` and each declared source title in `sourceTitles` that the text does not
 *   list (see the matching rule at the top of this file), naming the missing entry. Overlay ids
 *   are reported first, then titles, each in the order given; a repeated entry is reported once.
 *   An empty or whitespace-only entry never counts as listed.
 *
 * Every issue carries `cityId` and `file: path`. Returns no issues when everything is listed.
 */
export function checkAttribution(
  text: string | null,
  path: string,
  availableOverlayIds: readonly string[],
  sourceTitles: readonly string[],
  cityId: string,
): Issue[] {
  if (text === null) {
    return [
      error({
        cityId,
        file: path,
        rule: '12.3',
        message:
          `the attribution file ${path} was not found; create it and credit every available ` +
          'old-map overlay by id and every declared flood-point or drain source by title',
      }),
    ]
  }

  const issues: Issue[] = []
  for (const id of unique(availableOverlayIds)) {
    if (mentions(text, id, false)) continue
    issues.push(
      error({
        cityId,
        file: path,
        rule: '12.2',
        message: `${path} does not list available overlay id "${id}"; add a credit entry that names this id`,
      }),
    )
  }
  for (const title of unique(sourceTitles)) {
    if (mentions(text, title, true)) continue
    issues.push(
      error({
        cityId,
        file: path,
        rule: '12.2',
        message: `${path} does not list declared source title "${title}"; add a credit entry that names this title`,
      }),
    )
  }
  return issues
}

/** Characters that may not sit directly before or after a matched entry. */
const ENTRY_CHAR = '[\\p{L}\\p{M}\\p{N}_-]'

/** True when `text` lists `entry` as a whole entry, per the matching rule above. */
function mentions(text: string, entry: string, ignoreCase: boolean): boolean {
  const words = entry.trim().split(/\s+/u).filter((w) => w !== '')
  if (words.length === 0) return false
  const body = words.map(escapeRegExp).join('\\s+')
  const pattern = new RegExp(`(?<!${ENTRY_CHAR})${body}(?!${ENTRY_CHAR})`, ignoreCase ? 'iu' : 'u')
  return pattern.test(text)
}

/**
 * Escapes the regex syntax characters. `-` is left as is because the `u` flag rejects `\-`
 * outside a character class, and the pattern never puts an entry inside one.
 */
function escapeRegExp(s: string): string {
  return s.replace(/[\\^$.*+?()[\]{}|/]/gu, '\\$&')
}

/** First occurrence of each value, in order. */
function unique(values: readonly string[]): string[] {
  return [...new Set(values)]
}
