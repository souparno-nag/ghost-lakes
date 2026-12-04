export const INTRO_STORAGE_KEY = 'ghost-lakes:intro-seen'

export interface IntroStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export function browserIntroStorage(): IntroStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function introForced(search: string): boolean {
  return new URLSearchParams(search).get('intro') === '1'
}

export function browserIntroForced(): boolean {
  try {
    return typeof window !== 'undefined' && introForced(window.location.search)
  } catch {
    return false
  }
}

export function introWasSeen(storage: IntroStorage | null): boolean {
  if (!storage) return true
  try {
    return storage.getItem(INTRO_STORAGE_KEY) === '1'
  } catch {
    return true
  }
}

export function rememberIntro(storage: IntroStorage | null): void {
  if (!storage) return
  try {
    storage.setItem(INTRO_STORAGE_KEY, '1')
  } catch {
    // Storage may be unavailable in private browsing; the intro remains safely skippable.
  }
}
