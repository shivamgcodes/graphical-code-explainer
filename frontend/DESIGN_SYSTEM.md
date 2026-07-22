# Final design system — "Hairline Tactile" (graft winner)

Base: Hairline (winner, all 3 judges). Grafts: TactileDark depth-from-light bevel
into rest state; Spectral verification method (run as check, not regen).

## Palette (8, keys aligned to app palette.ts emitter, Hairline exact hexes)
indigo #9aa6e7, cyan #67afd3, teal #64c4bc, green #84bb87,
amber #d4b273, orange #e09e7d, rose #dc8f97, violet #c899cf
- All clear 6.84:1 on node bg, 7.79:1 on canvas (verified).
- Min pairwise OKLab dE 5.92 (amber/orange; left bar + position disambiguate).
- Edge-hover #7a7afc collision: nearest dE 13.43 (indigo) — wide berth.

## Tier widths (monotonic, no inversion): 300 / 240 / 216
Function card absolutely wider for mono signatures (wraps 2 lines) yet still smallest.

## Elevation: depth from LIGHT not shadow (TactileDark graft)
rest = inset 0 1px 0 rgba(255,255,255,0.06) + inset 0 -1px 0 rgba(0,0,0,0.35) + faint ambient.
Top highlight -> 0.08 on hover. Accent glow only hover/selected.

## States
hover = translateY(-1px), surface lift, border->accent, glow {accent}40.
selected = persistent inset ring (separate -inset-px span) + glow {accent}66.

See StructuredOutput tool call for final copy-paste values.
