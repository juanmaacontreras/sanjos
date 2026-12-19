import { useEffect, useRef } from 'react'

/**
 * Keeps the phone's back button inside the app.
 *
 * One extra history entry sits on top of the page. Pressing back pops it; we push it
 * again and, instead of leaving the site, close whatever is open on top (sheet, tab).
 * Chrome on Android skips history entries added without a user gesture, so the guard
 * is armed on the first touch and re-armed on every touch after a back press.
 */
const handlers: (() => void)[] = []
let armed = false

function arm() {
  if (armed) return
  armed = true
  history.pushState({ sanjosBack: true }, '')
}

export function installBackGuard() {
  window.addEventListener('pointerdown', arm, { capture: true })
  window.addEventListener('popstate', () => {
    armed = false
    arm()
    handlers.pop()?.()
  })
}

/** While `active`, the back button calls `onBack` instead of leaving the page. */
export function useBackClose(onBack: () => void, active = true) {
  const ref = useRef(onBack)
  ref.current = onBack
  useEffect(() => {
    if (!active) return
    const fn = () => ref.current()
    handlers.push(fn)
    return () => {
      const i = handlers.lastIndexOf(fn)
      if (i >= 0) handlers.splice(i, 1)
    }
  }, [active])
}
