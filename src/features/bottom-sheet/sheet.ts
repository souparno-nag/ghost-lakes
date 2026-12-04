export const SHEET_DRAG_THRESHOLD_PX = 24

export function sheetExpandedAfterDrag(
  current: boolean,
  startY: number,
  endY: number,
): boolean {
  const distance = startY - endY
  if (Math.abs(distance) < SHEET_DRAG_THRESHOLD_PX) return current
  return distance > 0
}
