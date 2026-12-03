import {
  ANALYTICS_RETENTION_OPTIONS,
  DATA_LAKE_MIRROR_RETENTION_OPTIONS,
  ISOC_DEFENDER_ANALYTICS_RETENTION_OPTIONS,
  ISOC_INCLUDED_ANALYTICS_SOURCE_IDS,
  type AnalyticsBillingMode,
  type RetentionSetting,
  type RetentionStrategy,
} from '../data/pricing'
import { getTierDefinition, defaultSelectedRetentionDays, type LogTierKey } from '../data/logTiers'

/**
 * Formats a day count as a human-readable retention period.
 * e.g. 30 → "30 days", 365 → "1 year", 1825 → "5 years"
 */
export function fmtRetentionDays(days: number): string {
  if (days < 365) return `${days} days`
  const years = days / 365
  const rounded = Math.round(years * 10) / 10
  return `${rounded === Math.floor(rounded) ? Math.floor(rounded) : rounded} ${rounded === 1 ? 'year' : 'years'}`
}

/**
 * Option label shown in the retention dropdown.
 * e.g. 90 → "90 days (included)", 1825 → "5 years"
 */
export function fmtRetentionOption(days: number, freeRetentionDays: number): string {
  const label = fmtRetentionDays(days)
  return days === freeRetentionDays ? `${label} (included)` : label
}

/** What a source keeps when the user has not chosen. Lake-only tables have no Analytics period. */
export function defaultRetentionSetting(tier: LogTierKey): RetentionSetting {
  if (tier === 'data-lake' || tier === 'basic') {
    return { analyticsDays: 0, totalDays: defaultSelectedRetentionDays(tier) }
  }
  const days = defaultSelectedRetentionDays('analytics')
  return { analyticsDays: days, totalDays: days }
}

/**
 * A stored setting applied to the tier the source is actually on.
 * A Data Lake tier table cannot carry Analytics days.
 */
export function resolveRetention(
  stored: RetentionSetting | undefined,
  tier: LogTierKey,
): RetentionSetting {
  const fallback = defaultRetentionSetting(tier)
  if (!stored || tier === 'basic') return tier === 'basic' ? defaultRetentionSetting('basic') : fallback
  if (tier === 'data-lake') {
    const totalDays = clampRetentionDays(stored.totalDays)
    return { analyticsDays: 0, totalDays: totalDays > 0 ? totalDays : fallback.totalDays }
  }
  const analyticsDays = clampRetentionDays(stored.analyticsDays)
  const totalDays = Math.max(analyticsDays, clampRetentionDays(stored.totalDays))
  return { analyticsDays, totalDays }
}

/** Longest selectable period. Matches the cap a share link is validated against. */
export const MAX_RETENTION_DAYS = 4380

export function clampRetentionDays(days: number): number {
  if (!Number.isFinite(days)) return 0
  return Math.min(MAX_RETENTION_DAYS, Math.max(0, Math.trunc(days)))
}

/**
 * Previous share links stored one strategy and one day count.
 * analytics-extended d becomes {d, d}; data-lake-mirror d becomes {90, d}
 * (or {d, d} when d is already inside the free window); a lake-only table
 * becomes {0, d}.
 */
export function retentionFromLegacy(
  days: number,
  tier: LogTierKey,
  strategy: RetentionStrategy,
): RetentionSetting {
  const totalDays = clampRetentionDays(days)
  if (tier === 'data-lake') return { analyticsDays: 0, totalDays }
  if (strategy === 'analytics-extended') return { analyticsDays: totalDays, totalDays }
  const included = getTierDefinition('analytics').freeRetentionDays
  const analyticsDays = Math.min(totalDays, included)
  return { analyticsDays, totalDays }
}

/** Interactive periods shown for this source. Included Defender data under ISOC uses Microsoft's four periods. */
export function analyticsRetentionOptions(
  sourceId: string,
  billing: AnalyticsBillingMode,
): readonly number[] {
  if (billing === 'defender-isoc' && ISOC_INCLUDED_ANALYTICS_SOURCE_IDS.has(sourceId)) {
    return ISOC_DEFENDER_ANALYTICS_RETENTION_OPTIONS
  }
  return ANALYTICS_RETENTION_OPTIONS
}

/** Keep a restored value visible even when it is not one of the standard steps. */
export function optionsIncluding(options: readonly number[], current: number): number[] {
  if (options.includes(current)) return [...options]
  return [...options, current].sort((a, b) => a - b)
}

/** Total retention options that are at least the interactive period. */
export function totalRetentionOptions(analyticsDays: number, tier: LogTierKey): number[] {
  if (tier === 'basic') return [...getTierDefinition('basic').retentionOptions]
  const base = tier === 'data-lake'
    ? getTierDefinition('data-lake').retentionOptions
    : DATA_LAKE_MIRROR_RETENTION_OPTIONS
  const options = base.filter(days => days >= analyticsDays)
  if (analyticsDays > 0 && !options.includes(analyticsDays)) options.unshift(analyticsDays)
  return options
}

export function withAnalyticsDays(
  current: RetentionSetting,
  analyticsDays: number,
): RetentionSetting {
  return {
    analyticsDays,
    totalDays: Math.max(current.totalDays, analyticsDays),
  }
}

export function withTotalDays(
  current: RetentionSetting,
  totalDays: number,
  tier: LogTierKey,
  sourceId: string,
  billing: AnalyticsBillingMode,
): RetentionSetting {
  if (tier === 'data-lake') return { analyticsDays: 0, totalDays }
  if (totalDays >= current.analyticsDays) return { ...current, totalDays }
  const options = analyticsRetentionOptions(sourceId, billing)
  const analyticsDays = [...options].reverse().find(days => days <= totalDays) ?? totalDays
  return { analyticsDays, totalDays }
}
