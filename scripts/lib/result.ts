// Issue model shared by every pipeline stage. Pure: no IO.
// A Validation_Error is an Issue with severity "error"; a Warning has severity "warning".

export type Severity = 'error' | 'warning'

export interface Issue {
  severity: Severity
  cityId: string
  /** Input file path, when applicable. */
  file?: string
  /** Feature id, when applicable. */
  fid?: number
  /** 1-based line number, when applicable. */
  line?: number
  /** Requirement reference, e.g. "3.1". */
  rule: string
  /** Plain, honest message. */
  message: string
}

/**
 * Where an issue came from: the city and, when a file is involved, its repo-relative path.
 * Parsers take this so every Issue they return names the city and file (glossary: Validation_Error).
 */
export type IssueContext = Pick<Issue, 'cityId' | 'file'>

export interface Result<T> {
  /** null when a blocking error prevented production. */
  value: T | null
  issues: Issue[]
}

export const error = (i: Omit<Issue, 'severity'>): Issue => ({ severity: 'error', ...i })

export const warning = (i: Omit<Issue, 'severity'>): Issue => ({ severity: 'warning', ...i })

export const hasErrors = (issues: Issue[]): boolean => issues.some((i) => i.severity === 'error')

/**
 * One-line, human-readable form of an issue, e.g.
 * `ERROR [bangalore] data/traced/bangalore/lakes-1914.geojson fid 3 (rule 3.1): unknown confidence "emedium"`
 */
export function formatIssue(issue: Issue): string {
  const parts = [issue.severity === 'error' ? 'ERROR' : 'WARNING', `[${issue.cityId}]`]
  if (issue.file !== undefined) parts.push(issue.file)
  if (issue.fid !== undefined) parts.push(`fid ${issue.fid}`)
  if (issue.line !== undefined) parts.push(`line ${issue.line}`)
  parts.push(`(rule ${issue.rule}):`)
  parts.push(issue.message)
  return parts.join(' ')
}
