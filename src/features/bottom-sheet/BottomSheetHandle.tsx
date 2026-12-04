import { useRef, type PointerEvent } from 'react'
import { SHEET_COLLAPSE_LABEL, SHEET_EXPAND_LABEL } from '../../content/states.ts'
import { SHEET_DRAG_THRESHOLD_PX, sheetExpandedAfterDrag } from './sheet.ts'

export interface BottomSheetHandleProps {
  expanded: boolean
  onExpandedChange: (expanded: boolean) => void
}

export function BottomSheetHandle({ expanded, onExpandedChange }: BottomSheetHandleProps) {
  const startY = useRef<number | null>(null)
  const dragged = useRef(false)

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    startY.current = event.clientY
    dragged.current = false
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    if (startY.current === null) return
    const distance = startY.current - event.clientY
    const next = sheetExpandedAfterDrag(expanded, startY.current, event.clientY)
    startY.current = null
    if (Math.abs(distance) < SHEET_DRAG_THRESHOLD_PX) return
    dragged.current = true
    onExpandedChange(next)
  }

  return (
    <button
      className="bottom-sheet__handle"
      type="button"
      aria-controls="app-sheet-body"
      aria-expanded={expanded}
      aria-label={expanded ? SHEET_COLLAPSE_LABEL : SHEET_EXPAND_LABEL}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        startY.current = null
      }}
      onClick={() => {
        if (dragged.current) {
          dragged.current = false
          return
        }
        onExpandedChange(!expanded)
      }}
    >
      <span aria-hidden="true" />
    </button>
  )
}
