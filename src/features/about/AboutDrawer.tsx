import { useEffect, useRef, type RefObject } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import {
  ABOUT_CLOSE_LABEL,
  ABOUT_KIRO_LOG_URL,
  ABOUT_SPECS_URL,
  ABOUT_TITLE,
  KIRO_LOG_LABEL,
  SPECS_LABEL,
  TRACE_GUIDE_ACTION,
  TRACE_YOUR_CITY_LABEL,
} from '../../content/states.ts'
import { ProofPanel } from '../proof/ProofPanel.tsx'
import type { ProofModel } from '../proof/proof.ts'
import { SourcesPanel } from '../sources/SourcesPanel.tsx'
import type { Credit } from '../sources/sources.ts'

export interface AboutDrawerProps {
  open: boolean
  onClose: () => void
  proof: ProofModel | null
  credits: Credit[] | null
  returnFocusRef?: RefObject<HTMLElement | null>
  /** Test seam; production follows the operating-system preference. */
  reducedMotion?: boolean
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'

export function AboutDrawer({
  open,
  onClose,
  proof,
  credits,
  returnFocusRef,
  reducedMotion,
}: AboutDrawerProps) {
  const systemReducedMotion = useReducedMotion()
  const reduce = reducedMotion ?? Boolean(systemReducedMotion)
  const drawerRef = useRef<HTMLElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const previousOverflow = document.body.style.overflow
    const returnFocus = returnFocusRef?.current
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== 'Tab') return
      const controls = [...(drawerRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])]
      if (controls.length === 0) return
      const first = controls[0]!
      const last = controls.at(-1)!
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      returnFocus?.focus()
    }
  }, [open, onClose, returnFocusRef])

  return (
    <AnimatePresence>
      {open && (
        <div className="about-layer">
          <motion.div
            className="about-layer__backdrop"
            aria-hidden="true"
            onClick={onClose}
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduce ? 0 : 0.2 }}
          />
          <motion.aside
            ref={drawerRef}
            className="about-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="about-drawer-title"
            initial={reduce ? false : { x: '100%', opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '100%', opacity: 0 }}
            transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 340, damping: 34 }}
          >
            <header className="about-drawer__header">
              <h2 id="about-drawer-title">{ABOUT_TITLE}</h2>
              <button
                ref={closeRef}
                className="about-drawer__close"
                type="button"
                onClick={onClose}
                aria-label={ABOUT_CLOSE_LABEL}
              >
                <span aria-hidden="true">×</span>
              </button>
            </header>
            <div className="about-drawer__body">
              {proof && <ProofPanel model={proof} />}
              {credits && <SourcesPanel credits={credits} />}
              <nav className="about-drawer__links" aria-label={ABOUT_TITLE}>
                {TRACE_GUIDE_ACTION.kind === 'link' && (
                  <a href={TRACE_GUIDE_ACTION.href} target="_blank" rel="noreferrer">
                    {TRACE_YOUR_CITY_LABEL}
                  </a>
                )}
                <a href={ABOUT_SPECS_URL} target="_blank" rel="noreferrer">
                  {SPECS_LABEL}
                </a>
                <a href={ABOUT_KIRO_LOG_URL} target="_blank" rel="noreferrer">
                  {KIRO_LOG_LABEL}
                </a>
              </nav>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
}
