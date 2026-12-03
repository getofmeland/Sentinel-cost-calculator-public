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
  type RetentionSetting,
} from '../data/pricing'
import { DEFENDER_SERVERS_FREE_GB_PER_SERVER_PER_DAY } from '../data/licenceBenefits'
import { round2 } from './round'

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

export function defenderRetentionShape(setting: RetentionSetting): DefenderRetentionShape {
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
  setting: RetentionSetting,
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
export interface IsocRetentionParts {
  totalUsd: number
  /** Defender extended charge, or additional-data interactive retention past 90 days */
  analyticsUsd: number
  /** Lake storage after Analytics retention, or the whole period for a lake-only table */
  lakeUsd: number
}

/**
 * Steady-state monthly retention, split so a source that is interactive for
 * part of the period and in the lake afterwards is not labelled as only one
 * of those charges.
 */
export function isocRetentionParts(
  gbPerDay: number,
  setting: RetentionSetting,
  includedDefender: boolean,
  rates: IsocRates,
): IsocRetentionParts {
  const storage = (days: number) =>
    (gbPerDay / DATA_LAKE_COMPRESSION_RATIO) * Math.max(0, days) * rates.dataLakeStorageUsdPerGbMonth

  if (setting.analyticsDays === 0) {
    const lake = storage(setting.totalDays)
    return { analyticsUsd: 0, lakeUsd: round2(lake), totalUsd: round2(lake) }
  }

  if (includedDefender) {
    const shape = defenderRetentionShape(setting)
    if (shape === 'included') return { analyticsUsd: 0, lakeUsd: 0, totalUsd: 0 }
    if (shape === 'lake-tail') {
      const lake = storage(setting.totalDays - setting.analyticsDays)
      return { analyticsUsd: 0, lakeUsd: round2(lake), totalUsd: round2(lake) }
    }
    const analyticsDays = billedDefenderAnalyticsDays(setting.analyticsDays)
    const analytics = gbPerDay * DAYS_PER_MONTH * rates.defenderExtendedRetentionUsdPerGb
      + gbPerDay * Math.max(0, analyticsDays - ISOC_DEFENDER_EXTENDED_RETENTION_MIN_DAYS)
        * rates.analyticsRetentionUsdPerGbMonth
    const lake = storage(setting.totalDays - analyticsDays)
    return { analyticsUsd: round2(analytics), lakeUsd: round2(lake), totalUsd: round2(analytics + lake) }
  }

  const analytics = gbPerDay * Math.max(0, setting.analyticsDays - ISOC_INCLUDED_RETENTION_DAYS)
    * rates.analyticsRetentionUsdPerGbMonth
  const lake = storage(setting.totalDays - setting.analyticsDays)
  return { analyticsUsd: round2(analytics), lakeUsd: round2(lake), totalUsd: round2(analytics + lake) }
}

export function isocRetentionUsd(
  gbPerDay: number,
  setting: RetentionSetting,
  includedDefender: boolean,
  rates: IsocRates,
): number {
  return isocRetentionParts(gbPerDay, setting, includedDefender, rates).totalUsd
}

export interface IsocRow {
  source: { id: string; isFree?: boolean; p2Eligible?: boolean }
  gbPerDay: number
  logTier: string
  retention: RetentionSetting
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
    const setting = row.logTier === 'data-lake'
      ? { analyticsDays: 0, totalDays: row.retention.totalDays }
      : row.retention

    if (row.logTier === 'analytics') {
      if (isIncluded) included += row.gbPerDay
      else {
        paid += row.gbPerDay
        if (row.source.p2Eligible) p2EligibleGb += row.gbPerDay
      }
    } else if (row.logTier === 'data-lake') {
      lakeGb += row.gbPerDay
    }

    const parts = isocRetentionParts(row.gbPerDay, setting, isIncluded, pricing.isoc)
    if (isIncluded) {
      defenderRetention += parts.totalUsd
      defenderExtended += parts.analyticsUsd
      defenderLakeTail += parts.lakeUsd
    } else {
      otherRetention += parts.totalUsd
      if (row.logTier === 'data-lake' || setting.analyticsDays === 0) byKind.dataLakeNative += parts.lakeUsd
      else {
        byKind.analyticsExtended += parts.analyticsUsd
        byKind.dataLakeMirror += parts.lakeUsd
      }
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
