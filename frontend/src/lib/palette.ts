// The package-color palette: muted/desaturated hues that stay distinguishable
// and legible on the near-black canvas (#0d0d0d). Each top-level package is
// assigned one color, kept consistent across every zoom level.
//
// NOTE: these are sensible defaults; the values are tuned by the design pass.
export interface PaletteEntry {
  key: string
  hex: string
}

export const PALETTE: PaletteEntry[] = [
  { key: 'indigo', hex: '#9aa6e7' },
  { key: 'cyan', hex: '#67afd3' },
  { key: 'teal', hex: '#64c4bc' },
  { key: 'green', hex: '#84bb87' },
  { key: 'amber', hex: '#d4b273' },
  { key: 'orange', hex: '#e09e7d' },
  { key: 'rose', hex: '#dc8f97' },
  { key: 'violet', hex: '#c899cf' },
]

/**
 * Deterministically assign each top-level package key a palette color, in the
 * order packages appear. Stable for a given graph so colors never reshuffle.
 */
export function buildPackageColorMap(packageKeys: string[]): Record<string, string> {
  const map: Record<string, string> = {}
  packageKeys.forEach((key, i) => {
    map[key] = PALETTE[i % PALETTE.length].hex
  })
  return map
}

/** Convert a #rrggbb hex + alpha (0-1) to an rgba() string. */
export function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/**
 * Mix a #rrggbb hex toward white by `amount` (0-1). Returns hex, so the result
 * still composes with withAlpha(). Used for the private-symbol accent variant:
 * a visibly different tint of the same package hue, not a dimmed one.
 */
export function lighten(hex: string, amount: number): string {
  const h = hex.replace('#', '')
  const mix = (i: number) => {
    const c = parseInt(h.slice(i, i + 2), 16)
    return Math.round(c + (255 - c) * amount)
      .toString(16)
      .padStart(2, '0')
  }
  return `#${mix(0)}${mix(2)}${mix(4)}`
}
