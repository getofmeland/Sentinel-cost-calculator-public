import { round2 } from './round'

export type CheaperSide = 'classic' | 'isoc' | 'same'

/** Which monthly total is lower. A penny either way counts as the same. */
export function cheaperSide(classicUsd: number, isocUsd: number): CheaperSide {
  const gap = round2(classicUsd) - round2(isocUsd)
  if (Math.abs(gap) < 0.01) return 'same'
  return gap < 0 ? 'classic' : 'isoc'
}

/**
 * The Defender for Servers P2 allowance is reported against ISOC and not
 * applied, because Microsoft has not said whether it covers that meter.
 * Returns true when applying it would change which side is cheaper.
 */
export function p2AllowanceChangesTheCheaperSide(
  classicUsd: number,
  isocUsd: number,
  isocWithP2Usd: number,
): boolean {
  return cheaperSide(classicUsd, isocUsd) !== cheaperSide(classicUsd, isocWithP2Usd)
}
