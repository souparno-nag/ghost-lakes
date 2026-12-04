export const RESULT_REVEAL = {
  cardDurationS: 0.3,
  wordDurationS: 0.18,
  wordStaggerS: 0.055,
  bodyDelayS: 0.28,
  bodyDurationS: 0.22,
  rippleDelayS: 0.16,
  rippleDurationS: 0.3,
} as const

export function resultRevealDurationMs(wordCount: number): number {
  const wordsEnd =
    RESULT_REVEAL.wordDurationS + Math.max(0, wordCount - 1) * RESULT_REVEAL.wordStaggerS
  const bodyEnd = RESULT_REVEAL.bodyDelayS + RESULT_REVEAL.bodyDurationS
  const rippleEnd = RESULT_REVEAL.rippleDelayS + RESULT_REVEAL.rippleDurationS
  return Math.round(
    Math.max(RESULT_REVEAL.cardDurationS, wordsEnd, bodyEnd, rippleEnd) * 1000,
  )
}
