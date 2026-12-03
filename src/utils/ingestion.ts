import { LOG_SOURCES, LogSource, PAYG_RATE_USD_PER_GB, EXCHANGE_RATE_USD_TO_GBP, DATA_LAKE_COMPRESSION_RATIO, PricingBundle, STATIC_PRICING_BUNDLE, type RetentionSetting } from '../data/pricing'
import { LogTierKey, DEFAULT_LOG_TIER, getTierDefinition } from '../data/logTiers'
import { interpolateRange } from '../data/tshirtSizes'
import { resolveRetention } from './retention'
import { round2 } from './round'

export interface SourceEstimateRow {
  source: LogSource
  gbPerDay: number
  logTier: LogTierKey
  retention: RetentionSetting
  /** Daily ingestion cost in USD for this source at its chosen tier rate (0 for free sources) */
  dailyCostUsd: number
  /** Monthly cost in USD for retention beyond the free period (0 if within free window) */
  retentionMonthlyCostUsd: number
  /** Interactive Analytics days beyond the free window, at the Log Analytics rate */
  analyticsRetentionUsd: number
  /** Lake storage from the end of Analytics retention to the total, on 6:1 volume */
  lakeRetentionUsd: number
}

export interface IngestionSummary {
  rows: SourceEstimateRow[]
  totalGbPerDay: number
  /** Non-free GB/day across all tiers */
  billableGbPerDay: number
  freeGbPerDay: number
  /** Non-free GB/day on Analytics tier — eligible for commitment tier discounts */
  analyticsGbPerDay: number
  /** Non-free GB/day on Data Lake tier */
  dataLakeGbPerDay: number
  /** Non-free GB/day on the Basic plan. Not eligible for commitment tiers. */
  basicGbPerDay: number
  /** Analytics PAYG daily cost USD — commitment tier savings on top of this */
  analyticsDailyCostUsd: number
  dataLakeDailyCostUsd: number
  basicDailyCostUsd: number
  /** Sum of all tier daily costs USD */
  totalDailyCostUsd: number
  totalDailyCostGbp: number
  /** Total monthly retention cost across all sources (sum of all three strategies) */
  retentionMonthlyCostUsd: number
  retentionMonthlyCostGbp: number
  /** Analytics sources using analytics-extended strategy */
  analyticsExtendedRetentionMonthlyCostUsd: number
  /** Analytics sources using data-lake-mirror strategy */
  dataLakeMirrorRetentionMonthlyCostUsd: number
  /** Native Data Lake tier sources (always uses compression) */
  dataLakeNativeRetentionMonthlyCostUsd: number
  // Kept for backwards compat — these now alias the new 3-way split
  analyticsRetentionMonthlyCostUsd: number
  dataLakeRetentionMonthlyCostUsd: number
}

/**
 * Monthly cost of retaining a source's data beyond its tier's free window.
 *
 * Retention is a flow-to-stock conversion: ingesting `gbPerDay` and holding it
 * for `extraDays` leaves `gbPerDay × extraDays` GB at rest, which is what the
 * per-GB-per-month rate is charged against.
 *
 * The free window is read from the tier definition rather than assumed. It was
 * previously hardcoded as 90 on the Analytics paths while the Data Lake path
 * read the tier definition, so editing logTiers.ts silently changed one and not
 * the other.
 *
 * Shared by summariseIngestion and computeServerWorkloadRows, which had
 * divergent copies of this arithmetic.
 */
export interface RetentionCostBreakdown {
  totalUsd: number
  /** Interactive days past the Analytics free window */
  analyticsUsd: number
  /** Compressed lake storage. The whole period when the table is lake-only. */
  lakeUsd: number
}

/**
 * Monthly classic retention for one source.
 *
 * Analytics days beyond the tier's free window (90) are charged at the Log
 * Analytics interactive rate, uncompressed. From analyticsDays to totalDays
 * the remainder is lake storage on 6:1 volume. A Data Lake tier table
 * (analyticsDays 0) pays that storage rate for the whole period: its free
 * window is zero.
 *
 * 180 interactive days and 730 total is
 * (GB/day × 90 × analytics rate) + (GB/day ÷ 6 × 550 × lake rate).
 */
export function retentionCostBreakdown(
  gbPerDay: number,
  setting: RetentionSetting,
  logTier: LogTierKey,
  pricing: PricingBundle,
): RetentionCostBreakdown {
  if (logTier === 'data-lake' || setting.analyticsDays <= 0) {
    const days = Math.max(0, setting.totalDays)
    const lakeUsd = round2(
      (gbPerDay / DATA_LAKE_COMPRESSION_RATIO) * days * pricing.dataLakeRetentionRateUsd,
    )
    return { analyticsUsd: 0, lakeUsd, totalUsd: lakeUsd }
  }

  const freeWindowDays = getTierDefinition('analytics').freeRetentionDays
  const analyticsExtra = Math.max(0, setting.analyticsDays - freeWindowDays)
  const lakeDays = Math.max(0, setting.totalDays - setting.analyticsDays)
  const analyticsUsd = round2(gbPerDay * analyticsExtra * pricing.analyticsExtendedRetentionRateUsd)
  const lakeUsd = round2(
    (gbPerDay / DATA_LAKE_COMPRESSION_RATIO) * lakeDays * pricing.dataLakeRetentionRateUsd,
  )
  return { analyticsUsd, lakeUsd, totalUsd: round2(analyticsUsd + lakeUsd) }
}

export function retentionCostUsd(
  gbPerDay: number,
  setting: RetentionSetting,
  logTier: LogTierKey,
  pricing: PricingBundle,
): number {
  return retentionCostBreakdown(gbPerDay, setting, logTier, pricing).totalUsd
}

export function midpoint(range: [number, number]): number {
  return (range[0] + range[1]) / 2
}

/**
 * How many of a device-scaled source an organisation of this size is likely to
 * run, used to seed the count before the user edits it.
 *
 * `defaultDeviceCount` is a fixed number calibrated for a small office, so a
 * 50,000-user estate was still seeded with two firewalls and two DNS servers
 * while its user-scaled sources grew a hundredfold. The two errors pull in
 * opposite directions and land in different pricing tiers, so they do not
 * cancel — the network side was simply understated at the top of the range.
 *
 * Scaling is sub-linear: infrastructure is consolidated and redundant rather
 * than provisioned per seat, so a tenfold headcount does not mean tenfold
 * firewalls. The seed never drops below the source's own default.
 */
export function scaledDeviceCount(source: LogSource, userCount: number): number {
  const base = source.defaultDeviceCount ?? 0
  if (source.scaleBy !== 'devices') return base

  // Populations that track headcount one-for-one, like managed workstations.
  // Everything else grows sub-linearly.
  if (source.devicesPerUser) {
    return Math.max(0, Math.round(sanitiseQuantity(userCount) * source.devicesPerUser))
  }
  if (base === 0) return base

  // Calibrated so the declared default holds at the 500-user reference point.
  const REFERENCE_USERS = 500
  const users = sanitiseQuantity(userCount, REFERENCE_USERS)
  const factor = Math.sqrt(Math.max(users, REFERENCE_USERS) / REFERENCE_USERS)
  return Math.max(base, Math.round(base * factor))
}

/**
 * Coerce an untrusted numeric input to a non-negative, finite value.
 *
 * The React inputs already clamp keystrokes, but the calculation layer is
 * reachable from anywhere — shared URLs, presets, or a future embed. A negative
 * manual GB value used to subtract from the customer's total, and a NaN turned
 * every downstream figure into NaN, both silently.
 */
export function sanitiseQuantity(value: number | undefined, fallback = 0): number {
  if (value === undefined || !Number.isFinite(value) || value < 0) return fallback
  return value
}

export function estimateSourceGbPerDay(
  source: LogSource,
  userCount: number,
  deviceCount?: number,
  selectedVariantId?: string,
  manualGbValue?: number,
  sizeMultiplier = 0.5,  // position within [min, max] range (0 = min, 1 = max)
): number {
  if (source.manualGbPerDay) return sanitiseQuantity(manualGbValue)

  const safeUserCount = sanitiseQuantity(userCount)

  // Apply variant overrides when a variant is selected
  let gbPerDeviceRange = source.gbPerDeviceRange
  let gbPer1000UsersRange = source.gbPer1000UsersRange
  const variantId = selectedVariantId ?? source.defaultVariantId
  if (variantId && source.variants) {
    const variant = source.variants.find(v => v.id === variantId)
    if (variant) {
      if (variant.gbPerDeviceRange) gbPerDeviceRange = variant.gbPerDeviceRange
      if (variant.gbPer1000UsersRange) gbPer1000UsersRange = variant.gbPer1000UsersRange
    }
  }

  if (source.scaleBy === 'devices' && gbPerDeviceRange) {
    // An explicit count always wins; the scaled seed only fills the gap.
    const count = sanitiseQuantity(deviceCount, scaledDeviceCount(source, safeUserCount))
    return round2(interpolateRange(gbPerDeviceRange[0], gbPerDeviceRange[1], sizeMultiplier) * count)
  }
  if (gbPer1000UsersRange) {
    return round2(interpolateRange(gbPer1000UsersRange[0], gbPer1000UsersRange[1], sizeMultiplier) * (safeUserCount / 1000))
  }
  return 0
}

export function summariseIngestion(
  selectedIds: Set<string>,
  userCount: number,
  deviceCounts: Record<string, number>,
  logTiers: Record<string, LogTierKey>,
  retention: Record<string, RetentionSetting> = {},
  selectedVariants: Record<string, string> = {},
  manualGbValues: Record<string, number> = {},
  pricing: PricingBundle = STATIC_PRICING_BUNDLE,
  fxRate: number = EXCHANGE_RATE_USD_TO_GBP,
  sourceSizeMultipliers: Record<string, number> = {},
  additionalRows: SourceEstimateRow[] = [],
): IngestionSummary {
  const rows: SourceEstimateRow[] = LOG_SOURCES
    .filter(source => selectedIds.has(source.id))
    .map(source => {
      const deviceCount = deviceCounts[source.id]
      const gbPerDay = estimateSourceGbPerDay(
        source, userCount, deviceCount,
        selectedVariants[source.id] ?? source.defaultVariantId,
        manualGbValues[source.id],
        sourceSizeMultipliers[source.id] ?? 0.5,
      )
      const logTier: LogTierKey = (logTiers[source.id] as LogTierKey | undefined) ?? DEFAULT_LOG_TIER
      const logTierRate = logTier === 'data-lake'
        ? pricing.dataLakeRateUsd
        : logTier === 'basic'
          ? pricing.basicLogsRateUsd
          : pricing.paygRateUsd
      const dailyCostUsd = source.isFree ? 0 : round2(gbPerDay * logTierRate)

      const selectedRetention = resolveRetention(retention[source.id], logTier)
      // Free sources carry no retention charge. Microsoft's pages disagree on
      // whether AzureActivity retention beyond 90 days is billed. Left at zero
      // until that is confirmed, rather than guessing a charge.
      const cost = source.isFree
        ? { totalUsd: 0, analyticsUsd: 0, lakeUsd: 0 }
        : retentionCostBreakdown(gbPerDay, selectedRetention, logTier, pricing)

      return {
        source,
        gbPerDay,
        logTier,
        retention: selectedRetention,
        dailyCostUsd,
        retentionMonthlyCostUsd: cost.totalUsd,
        analyticsRetentionUsd: cost.analyticsUsd,
        lakeRetentionUsd: cost.lakeUsd,
      }
    })

  // Merge pre-computed server workload rows
  const allRows = [...rows, ...additionalRows]

  const totalGbPerDay = round2(allRows.reduce((s, r) => s + r.gbPerDay, 0))
  const freeGbPerDay = round2(
    allRows.filter(r => r.source.isFree).reduce((s, r) => s + r.gbPerDay, 0),
  )

  const nonFreeRows = allRows.filter(r => !r.source.isFree)
  const analyticsGbPerDay = round2(
    nonFreeRows.filter(r => r.logTier === 'analytics').reduce((s, r) => s + r.gbPerDay, 0),
  )
  const dataLakeGbPerDay = round2(
    nonFreeRows.filter(r => r.logTier === 'data-lake').reduce((s, r) => s + r.gbPerDay, 0),
  )
  const basicGbPerDay = round2(
    nonFreeRows.filter(r => r.logTier === 'basic').reduce((s, r) => s + r.gbPerDay, 0),
  )
  const billableGbPerDay = round2(analyticsGbPerDay + dataLakeGbPerDay + basicGbPerDay)

  const analyticsDailyCostUsd = round2(analyticsGbPerDay * pricing.paygRateUsd)
  const dataLakeDailyCostUsd = round2(
    nonFreeRows.filter(r => r.logTier === 'data-lake').reduce((s, r) => s + r.dailyCostUsd, 0),
  )
  const basicDailyCostUsd = round2(
    nonFreeRows.filter(r => r.logTier === 'basic').reduce((s, r) => s + r.dailyCostUsd, 0),
  )
  const totalDailyCostUsd = round2(analyticsDailyCostUsd + dataLakeDailyCostUsd + basicDailyCostUsd)
  const totalDailyCostGbp = round2(totalDailyCostUsd * fxRate)

  // One source can pay both interactive retention and a lake tail, so the
  // buckets sum the two parts rather than classifying the whole row.
  const analyticsExtendedRetentionMonthlyCostUsd = round2(
    allRows.filter(r => r.logTier === 'analytics').reduce((s, r) => s + r.analyticsRetentionUsd, 0)
  )
  const dataLakeMirrorRetentionMonthlyCostUsd = round2(
    allRows.filter(r => r.logTier === 'analytics').reduce((s, r) => s + r.lakeRetentionUsd, 0)
  )
  const dataLakeNativeRetentionMonthlyCostUsd = round2(
    allRows.filter(r => r.logTier === 'data-lake').reduce((s, r) => s + r.lakeRetentionUsd, 0)
  )
  const retentionMonthlyCostUsd = round2(
    analyticsExtendedRetentionMonthlyCostUsd + dataLakeMirrorRetentionMonthlyCostUsd + dataLakeNativeRetentionMonthlyCostUsd
  )
  const retentionMonthlyCostGbp = round2(retentionMonthlyCostUsd * fxRate)

  // Backwards-compat aliases
  const analyticsRetentionMonthlyCostUsd = round2(analyticsExtendedRetentionMonthlyCostUsd + dataLakeMirrorRetentionMonthlyCostUsd)
  const dataLakeRetentionMonthlyCostUsd = dataLakeNativeRetentionMonthlyCostUsd

  return {
    rows: allRows,
    totalGbPerDay,
    billableGbPerDay,
    freeGbPerDay,
    analyticsGbPerDay,
    dataLakeGbPerDay,
    basicGbPerDay,
    analyticsDailyCostUsd,
    dataLakeDailyCostUsd,
    basicDailyCostUsd,
    totalDailyCostUsd,
    totalDailyCostGbp,
    retentionMonthlyCostUsd,
    retentionMonthlyCostGbp,
    analyticsExtendedRetentionMonthlyCostUsd,
    dataLakeMirrorRetentionMonthlyCostUsd,
    dataLakeNativeRetentionMonthlyCostUsd,
    analyticsRetentionMonthlyCostUsd,
    dataLakeRetentionMonthlyCostUsd,
  }
}

// Keep these exports for any files that may still import them directly
export { PAYG_RATE_USD_PER_GB, EXCHANGE_RATE_USD_TO_GBP }
