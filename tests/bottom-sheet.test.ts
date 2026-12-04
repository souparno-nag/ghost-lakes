import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { BottomSheetHandle } from '../src/features/bottom-sheet/BottomSheetHandle.tsx'
import { sheetExpandedAfterDrag } from '../src/features/bottom-sheet/sheet.ts'

describe('phone bottom sheet', () => {
  it('uses a native toggle with its current expansion state', () => {
    const collapsed = renderToStaticMarkup(
      createElement(BottomSheetHandle, { expanded: false, onExpandedChange: () => {} }),
    )
    const expanded = renderToStaticMarkup(
      createElement(BottomSheetHandle, { expanded: true, onExpandedChange: () => {} }),
    )
    expect(collapsed).toContain('aria-expanded="false"')
    expect(collapsed).toContain('aria-label="Expand details"')
    expect(expanded).toContain('aria-expanded="true"')
    expect(expanded).toContain('aria-label="Collapse details"')
  })

  it('expands on an upward drag and collapses on a downward drag', () => {
    expect(sheetExpandedAfterDrag(false, 300, 250)).toBe(true)
    expect(sheetExpandedAfterDrag(true, 250, 300)).toBe(false)
    expect(sheetExpandedAfterDrag(false, 300, 290)).toBe(false)
    expect(sheetExpandedAfterDrag(true, 300, 290)).toBe(true)
  })
})
