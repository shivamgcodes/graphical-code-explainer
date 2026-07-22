// Honor the OS "reduce motion" setting for JS-driven camera animations.
// (CSS transitions/animations are handled by a media query in index.css.)
let mql: MediaQueryList | null = null

export function reducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  if (!mql) mql = window.matchMedia('(prefers-reduced-motion: reduce)')
  return mql.matches
}

/** Returns 0 when reduced-motion is on, otherwise the given duration. */
export function camDur(ms: number): number {
  return reducedMotion() ? 0 : ms
}
