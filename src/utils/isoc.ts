// Defender ISOC pricing: ingestion, retention and data lake on the ISOC price
// list, with Microsoft's rule for extending retention on included Defender data.
//
// Source for the rules:
// https://learn.microsoft.com/en-us/azure/sentinel/manage-table-tiers-retention-isoc#retention-pricing
// https://learn.microsoft.com/en-us/defender-xdr/integrated-security-operations-data-billing-retention
//
// - Listed Defender data is included for 90 days at no charge.
// - Extending it starts at 180 days. One per-GB charge ("Defender Extended
//   Retention Analysis") covers the first 180 days; 90 to 180 days is billed
//   at the 180-day rate. Analytics retention beyond 180 days is per GB-month.
// - Data kept in the lake after its Analytics retention pays storage only.
// - Data sent straight to the Data Lake tier pays ingestion, processing and
//   storage for the whole retention period. Defender data still keeps its
//   included Analytics period in that case.
// - Additional (non-Defender) data has 90 days included, then the ISOC
//   Analytics retention rate, then lake storage.

import {
  DATA_LAKE_COMPRESSION_RATIO,
  DAYS_PER_MONTH,
  ISOC_DEFENDER_EXTENDED_RETENTION_MIN_DAYS,
  ISOC_INCLUDED_ANALYTICS_SOURCE_IDS,
  ISOC_INCLUDED_RETENTION_DAYS,
  IsocRates,
  PricingBundle,
  RetentionStrategy,
} from '../data/pricing'
import { DEFENDER_SERVERS_FREE_GB_PER_SERVER_PER_DAY } from '../data/licenceBenefits'
import type { LogTierKey } from '../data/logTiers'
import { round2 } from './round'

/** Analytics and total retention in days, as Microsoft's Manage table screen sets them. */
export interface IsocRetentionSetting {
  /** 0 for a table on the Data Lake tier only */
  analyticsDays: number
  totalDays: number
}

/**
 * Map the calculator's single retention setting onto Analytics and total days.
 * - Analytics Extended keeps the data interactive for the whole period.
 * - Mirror to Data Lake keeps the included 90 days interactive, then the lake.
 * - A Data Lake tier table has no Analytics retention.
 */
export function isocRetentionSetting(
  retentionDays: number,
  logTier: LogTierKey,
  strategy: RetentionStrategy,
): IsocRetentionSetting {
  const days = Math.max(0, retentionDays)
  if (logTier === 'data-lake') return { analyticsDays: 0, totalDays: days }
  if (strategy === 'analytics-extended') return { analyticsDays: days, totalDays: days }
  const analyticsDays = Math.min(days, ISOC_INCLUDED_RETENTION_DAYS)
  return { analyticsDays, totalDays: Math.max(days, analyticsDays) }
}

/**
 * Analytics retention Microsoft actually bills for included Defender data.
 * Up to 90 days is the included benefit; anything longer is at least 180.
 */
export function billedDefenderAnalyticsDays(analyticsDays: number): number {
  if (analyticsDays <= ISOC_INCLUDED_RETENTION_DAYS) return analyticsDays
  return Math.max(analyticsDays, ISOC_DEFENDER_EXTENDED_RETENTION_MIN_DAYS)
}

/**
 * Which ISOC retention shape applies to an Analytics-tier Defender source.
 * Data Lake tier tables (analyticsDays === 0) are priced separately: they pay
 * lake ingestion and processing, plus storage for the whole period.
 */
export type DefenderRetentionShape = 'included' | 'extended' | 'lake-tail'

export function defenderRetentionShape(setting: IsocRetentionSetting): DefenderRetentionShape {
  if (setting.analyticsDays > ISOC_INCLUDED_RETENTION_DAYS) return 'extended'
  // A 90-day Analytics period with a longer total is a lake tail: storage only
  // after Analytics ends, with no lake ingestion or processing.
  if (setting.analyticsDays > 0 && setting.totalDays > setting.analyticsDays) return 'lake-tail'
  return 'included'
}

/**
 * Lifetime retention price for 1 GB ingested, as the Defender portal's Manage
 * table screen estimates it. Uses Microsoft's 30-day month so the result can
 * be checked against their worked examples. Excludes the ingestion charge for
 * additional data, as Microsoft's estimate does; includes lake ingestion and
 * processing for Data Lake tier tables, as Microsoft's estimate does.
 */
export function isocRetentionUsdPerGb(
  setting: IsocRetentionSetting,
  includedDefender: boolean,
  rates: IsocRates,
  daysPerMonth = 30,
): number {
  const storagePerGbDay = rates.dataLakeStorageUsdPerGbMonth / DATA_LAKE_COMPRESSION_RATIO / daysPerMonth
  const retentionPerGbDay = rates.analyticsRetentionUsdPerGbMonth / daysPerMonth

  if (setting.analyticsDays === 0) {
    return rates.dataLakeIngestionUsdPerGb + setting.totalDays * storagePerGbDay
  }

  if (includedDefender) {
    const shape = defenderRetentionShape(setting)
    if (shape === 'included') return 0
    if (shape === 'lake-tail') {
      return Math.max(0, setting.totalDays - setting.analyticsDays) * storagePerGbDay
    }
    const analytics = billedDefenderAnalyticsDays(setting.analyticsDays)
    return rates.defenderExtendedRetentionUsdPerGb
      + Math.max(0, analytics - ISOC_DEFENDER_EXTENDED_RETENTION_MIN_DAYS) * retentionPerGbDay
      + Math.max(0, setting.totalDays - analytics) * storagePerGbDay
  }

  return Math.max(0, setting.analyticsDays - ISOC_INCLUDED_RETENTION_DAYS) * retentionPerGbDay
    + Math.max(0, setting.totalDays - setting.analyticsDays) * storagePerGbDay
}

/**
 * Steady-state monthly retention cost of a source on ISOC. Same convention as
 * classic retentionCostUsd: GB/day x days held x per-GB-month rate, which is
 * the stock of data the rate is charged against. For a Data Lake tier table
 * this is storage only; its ingestion is in IsocMonthly.dataLakeIngestionUsd.
 */
export function isocRetentionUsd(
  gbPerDay: number,
  setting: IsocRetentionSetting,
  includedDefender: boolean,
  rates: IsocRates,
): number {
  const storageStock = (days: number) => (gbPerDay / DATA_LAKE_COMPRESSION_RATIO) * Math.max(0, days)

  if (setting.analyticsDays === 0) {
    return round2(storageStock(setting.totalDays) * rates.dataLakeStorageUsdPerGbMonth)
  }

  if (includedDefender) {
    const shape = defenderRetentionShape(setting)
    if (shape === 'included') return 0
    if (shape === 'lake-tail') {
      return round2(
        storageStock(setting.totalDays - setting.analyticsDays) * rates.dataLakeStorageUsdPerGbMonth,
      )
    }
    const analytics = billedDefenderAnalyticsDays(setting.analyticsDays)
    return round2(
      gbPerDay * DAYS_PER_MONTH * rates.defenderExtendedRetentionUsdPerGb
        + gbPerDay * Math.max(0, analytics - ISOC_DEFENDER_EXTENDED_RETENTION_MIN_DAYS)
          * rates.analyticsRetentionUsdPerGbMonth
        + storageStock(setting.totalDays - analytics) * rates.dataLakeStorageUsdPerGbMonth,
    )
  }

  return round2(
    gbPerDay * Math.max(0, setting.analyticsDays - ISOC_INCLUDED_RETENTION_DAYS)
      * rates.analyticsRetentionUsdPerGbMonth
      + storageStock(setting.totalDays - setting.analyticsDays) * rates.dataLakeStorageUsdPerGbMonth,
  )
}

export interface IsocRow {
  source: { id: string; isFree?: boolean; p2Eligible?: boolean }
  gbPerDay: number
  logTier: string
  retentionStrategy: RetentionStrategy
  retentionDays: number
}

export interface IsocMonthly {
  /** Additional Analytics data on "Pay As You Go Analysis" */
  ingestionUsd: number
  /** Data Lake tier ingestion and processing, on the ISOC lake meters */
  dataLakeIngestionUsd: number
  /** Retention for included Defender sources: extended Analytics or a lake tail */
  defenderRetentionUsd: number
  /**
   * defenderRetentionUsd split so the summary can label the 180-day per-GB
   * charge only when Analytics retention is actually extended.
   */
  defenderRetentionByKind: { extended: number; lakeTail: number }
  /** Retention for everything else, on ISOC retention and lake storage meters */
  otherRetentionUsd: number
  /**
   * otherRetentionUsd split the way the classic summary splits retention, so a
   * side-by-side table can line the two up row for row.
   */
  otherRetentionByKind: { analyticsExtended: number; dataLakeMirror: number; dataLakeNative: number }
  /** Sum of the four lines above. Opt-in compute is added by the caller. */
  totalExComputeUsd: number
  paidGbPerDay: number
  includedGbPerDay: number
  /**
   * What the Defender for Servers P2 allowance would take off the ISOC meter
   * if it applied there. Microsoft has not said whether it does, so the total
   * above does not include it.
   */
  p2UnconfirmedGrantGbPerDay: number
  p2UnconfirmedSavingUsd: number
}

/**
 * Monthly ISOC cost of an estimate. Free sources cost nothing and carry no
 * retention, as in the classic path.
 */
export function computeIsocMonthly(
  rows: ReadonlyArray<IsocRow>,
  pricing: PricingBundle,
  p2: { enabled: boolean; enrolledServers: number } = { enabled: false, enrolledServers: 0 },
): IsocMonthly {
  let paid = 0
  let included = 0
  let lakeGb = 0
  let defenderRetention = 0
  let defenderExtended = 0
  let defenderLakeTail = 0
  let otherRetention = 0
  let p2EligibleGb = 0
  const byKind = { analyticsExtended: 0, dataLakeMirror: 0, dataLakeNative: 0 }

  for (const row of rows) {
    if (row.source.isFree) continue
    const isIncluded = ISOC_INCLUDED_ANALYTICS_SOURCE_IDS.has(row.source.id)
    const setting = isocRetentionSetting(row.retentionDays, row.logTier as LogTierKey, row.retentionStrategy)

    if (row.logTier === 'analytics') {
      if (isIncluded) included += row.gbPerDay
      else {
        paid += row.gbPerDay
        if (row.source.p2Eligible) p2EligibleGb += row.gbPerDay
      }
    } else if (row.logTier === 'data-lake') {
      lakeGb += row.gbPerDay
    }

    const retention = isocRetentionUsd(row.gbPerDay, setting, isIncluded, pricing.isoc)
    if (isIncluded) {
      defenderRetention += retention
      if (setting.analyticsDays > ISOC_INCLUDED_RETENTION_DAYS) defenderExtended += retention
      else defenderLakeTail += retention
    } else {
      otherRetention += retention
      if (row.logTier === 'data-lake') byKind.dataLakeNative += retention
      else if (row.retentionStrategy === 'analytics-extended') byKind.analyticsExtended += retention
      else byKind.dataLakeMirror += retention
    }
  }

  const ingestionUsd = round2(paid * pricing.defenderIsocRateUsd * DAYS_PER_MONTH)
  const dataLakeIngestionUsd = round2(lakeGb * pricing.isoc.dataLakeIngestionUsdPerGb * DAYS_PER_MONTH)
  const p2Allowance = p2.enabled ? Math.max(0, p2.enrolledServers) * DEFENDER_SERVERS_FREE_GB_PER_SERVER_PER_DAY : 0
  const p2Grant = round2(Math.min(p2Allowance, p2EligibleGb))

  return {
    ingestionUsd,
    dataLakeIngestionUsd,
    defenderRetentionUsd: round2(defenderRetention),
    defenderRetentionByKind: {
      extended: round2(defenderExtended),
      lakeTail: round2(defenderLakeTail),
    },
    otherRetentionUsd: round2(otherRetention),
    otherRetentionByKind: {
      analyticsExtended: round2(byKind.analyticsExtended),
      dataLakeMirror: round2(byKind.dataLakeMirror),
      dataLakeNative: round2(byKind.dataLakeNative),
    },
    totalExComputeUsd: round2(ingestionUsd + dataLakeIngestionUsd + defenderRetention + otherRetention),
    paidGbPerDay: round2(paid),
    includedGbPerDay: round2(included),
    p2UnconfirmedGrantGbPerDay: p2Grant,
    p2UnconfirmedSavingUsd: round2(p2Grant * pricing.defenderIsocRateUsd * DAYS_PER_MONTH),
  }
}
