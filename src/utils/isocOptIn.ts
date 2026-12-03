import { DAYS_PER_MONTH, type PricingBundle } from '../data/pricing'
import { isIsocIncludedTable } from '../data/isocIncludedTables'
import { isocRetentionUsd } from './isoc'
import { round2 } from './round'
import type { UsageRow } from './usageParser'

export const ISOC_DEFENDER_ANALYTICS_DAY_OPTIONS = [90, 180, 365, 730] as const
export type IsocDefenderAnalyticsDays = typeof ISOC_DEFENDER_ANALYTICS_DAY_OPTIONS[number]

export interface IsocOptInInput {
  /** Interactive retention for included Defender data after opting in. */
  defenderAnalyticsDays: IsocDefenderAnalyticsDays
  /** Negotiated discount on the current classic bill, as a percentage. Not applied to ISOC. */
  discountPercent: number
  dedicatedCluster: boolean
  /** Onboarded to the Sentinel data lake before 23 September 2026. */
  dataLakeOnboardedBeforeCutoff: boolean
}

export interface IsocOptInResult {
  /** Tenants already on the data lake before the cut-off cannot opt in yet. */
  blocked: boolean
  /** Today's bill after the commitment tier, grants and the negotiated discount. */
  todayMonthlyUsd: number
  /**
   * ISOC bill. Included tables pay only Defender retention past 90 days.
   * Everything else is on the ISOC meter: no commitment tier, no E5 grant,
   * no discount. The P2 allowance is not applied.
   */
  isocMonthlyUsd: number
  /** Positive when opting in costs less than today. */
  monthlyDifferenceUsd: number
  includedGbPerDay: number
  otherGbPerDay: number
  defenderRetentionUsd: number
  dedicatedCluster: boolean
}

/**
 * Price opting an existing workspace into Defender ISOC.
 *
 * `todayAfterTierAndGrantsUsd` is the classic monthly total already net of
 * the commitment tier and the E5 and P2 grants. The discount is applied only
 * to that side.
 */
export function compareIsocOptIn(
  rows: ReadonlyArray<Pick<UsageRow, 'tableName' | 'billableGbPerDay'>>,
  todayAfterTierAndGrantsUsd: number,
  input: IsocOptInInput,
  pricing: PricingBundle,
): IsocOptInResult {
  const discount = Math.min(100, Math.max(0, Number.isFinite(input.discountPercent) ? input.discountPercent : 0))
  const todayMonthlyUsd = round2(Math.max(0, todayAfterTierAndGrantsUsd) * (1 - discount / 100))

  let includedGb = 0
  let otherGb = 0
  let defenderRetention = 0
  let otherIngestion = 0
  const analyticsDays = input.defenderAnalyticsDays

  for (const row of rows) {
    const gb = Math.max(0, row.billableGbPerDay)
    if (gb === 0) continue
    if (isIsocIncludedTable(row.tableName)) {
      includedGb += gb
      defenderRetention += isocRetentionUsd(
        gb,
        { analyticsDays, totalDays: analyticsDays },
        true,
        pricing.isoc,
      )
    } else {
      otherGb += gb
      otherIngestion += gb * pricing.defenderIsocRateUsd * DAYS_PER_MONTH
    }
  }

  const isocMonthlyUsd = round2(defenderRetention + otherIngestion)
  return {
    blocked: input.dataLakeOnboardedBeforeCutoff,
    todayMonthlyUsd,
    isocMonthlyUsd,
    monthlyDifferenceUsd: round2(todayMonthlyUsd - isocMonthlyUsd),
    includedGbPerDay: round2(includedGb),
    otherGbPerDay: round2(otherGb),
    defenderRetentionUsd: round2(defenderRetention),
    dedicatedCluster: input.dedicatedCluster,
  }
}
