// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { DAYS_PER_MONTH, STATIC_PRICING_BUNDLE } from '../../data/pricing'
import { computeLicenceBenefits } from '../licenceBenefits'
import type { SourceEstimateRow } from '../ingestion'

const entra: SourceEstimateRow = {
  source: {
    id: 'entra-id',
    label: 'Entra ID',
    group: 'identity',
    scaleBy: 'users',
    isFree: false,
  },
  gbPerDay: 2,
  logTier: 'analytics',
  retention: { analyticsDays: 90, totalDays: 90 },
  dailyCostUsd: 0,
  retentionMonthlyCostUsd: 0,
  analyticsRetentionUsd: 0,
  lakeRetentionUsd: 0,
}

describe('licence savings use the recommended effective rate', () => {
  it('keeps the grant in gigabytes and reprices the saving', () => {
    const payg = computeLicenceBenefits([entra], 2, 'e5', 1000, false, 0, STATIC_PRICING_BUNDLE)
    const discounted = STATIC_PRICING_BUNDLE.paygRateUsd / 2
    const valued = computeLicenceBenefits(
      [entra], 2, 'e5', 1000, false, 0, STATIC_PRICING_BUNDLE, discounted,
    )
    expect(valued.e5GrantGbPerDay).toBe(payg.e5GrantGbPerDay)
    expect(valued.billableAnalyticsGbPerDay).toBe(payg.billableAnalyticsGbPerDay)
    expect(valued.e5SavedMonthlyUsd).toBeCloseTo(payg.e5GrantGbPerDay * DAYS_PER_MONTH * discounted, 2)
    expect(valued.e5SavedMonthlyUsd).toBeLessThan(payg.e5SavedMonthlyUsd)
  })
})
