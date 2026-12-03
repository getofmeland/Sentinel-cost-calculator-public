// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { DAYS_PER_MONTH, STATIC_PRICING_BUNDLE } from '../../data/pricing'
import { E5_ELIGIBLE_TABLES } from '../../data/grantEligibleTables'
import { ISOC_INCLUDED_TABLES, isIsocIncludedTable } from '../../data/isocIncludedTables'
import { compareIsocOptIn } from '../isocOptIn'

describe('ISOC included tables', () => {
  it('is a separate list from the classic E5 grant', () => {
    expect(ISOC_INCLUDED_TABLES).not.toBe(E5_ELIGIBLE_TABLES)
    expect(isIsocIncludedTable('DeviceEvents')).toBe(true)
    expect(isIsocIncludedTable('CloudAppEvents')).toBe(true)
    expect(isIsocIncludedTable('OAuthAppInfo')).toBe(true)
    expect(isIsocIncludedTable('EntraIdSignInEvents')).toBe(true)
    expect(isIsocIncludedTable('EntraIdSpnSignInEvents')).toBe(true)
    expect(isIsocIncludedTable('GraphAPIAuditEvents')).toBe(true)
    expect(isIsocIncludedTable('SecurityEvent')).toBe(false)
    // Retention exceptions stay off the included 90-day set.
    expect(isIsocIncludedTable('AgentsInfo')).toBe(false)
    expect(isIsocIncludedTable('IdentityAccountInfo')).toBe(false)
  })
})

describe('compareIsocOptIn', () => {
  const rows = [
    { tableName: 'DeviceEvents', billableGbPerDay: 4 },
    { tableName: 'SecurityEvent', billableGbPerDay: 10 },
  ]
  const base = {
    defenderAnalyticsDays: 90 as const,
    discountPercent: 10,
    dedicatedCluster: false,
    dataLakeOnboardedBeforeCutoff: false,
  }

  it('drops included tables from the meter and prices the rest at the ISOC rate with no discount', () => {
    const result = compareIsocOptIn(rows, 1000, base, STATIC_PRICING_BUNDLE)
    expect(result.todayMonthlyUsd).toBe(900)
    expect(result.includedGbPerDay).toBe(4)
    expect(result.otherGbPerDay).toBe(10)
    expect(result.defenderRetentionUsd).toBe(0)
    expect(result.isocMonthlyUsd).toBeCloseTo(10 * STATIC_PRICING_BUNDLE.defenderIsocRateUsd * DAYS_PER_MONTH, 1)
    expect(result.monthlyDifferenceUsd).toBeCloseTo(result.todayMonthlyUsd - result.isocMonthlyUsd, 2)
    expect(result.blocked).toBe(false)
  })

  it('charges Defender retention once Analytics retention passes 90 days', () => {
    const at90 = compareIsocOptIn(rows, 1000, base, STATIC_PRICING_BUNDLE)
    const at180 = compareIsocOptIn(rows, 1000, { ...base, defenderAnalyticsDays: 180 }, STATIC_PRICING_BUNDLE)
    expect(at180.defenderRetentionUsd).toBeGreaterThan(at90.defenderRetentionUsd)
    expect(at180.isocMonthlyUsd).toBeGreaterThan(at90.isocMonthlyUsd)
  })

  it('blocks opt-in when the tenant joined the data lake before the cut-off', () => {
    const result = compareIsocOptIn(
      rows,
      1000,
      { ...base, dataLakeOnboardedBeforeCutoff: true },
      STATIC_PRICING_BUNDLE,
    )
    expect(result.blocked).toBe(true)
  })
})
