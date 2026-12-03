// The only place the app reads connection status (ghost-map Requirements 2.4, 2.5, 3.8, 3.9).
// The boolean is passed into pure functions such as `selectPanel` as data; they never read
// `navigator` themselves.

import { useSyncExternalStore } from 'react'

function subscribe(onChange: () => void): () => void {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

const getSnapshot = (): boolean => navigator.onLine
// No server rendering today; assume online so a pre-render never shows the offline state.
const getServerSnapshot = (): boolean => true

export function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
