// @vitest-environment node
/**
 * The P2 allowance is reported against ISOC and not applied. A 15,000-seat
 * estate with 400 P2 servers and 100 GB/day of SecurityEvent is the case
 * where applying it would change which side is cheaper.
 */
import { describe, it, expect } from 'vitest'
import { DAYS_PER_MONTH, STATIC_PRICING_BUNDLE } from '../../data/pricing'
import { computeLicenceBenefits } from '../licenceBenefits'
import { computeIsocMonthly } from '../isoc'
import { p2AllowanceChangesTheCheaperSide } from '../billingComparison'
import type { SourceEstimateRow } from '../ingestion'

describe('P2 allowance badge', () => {
  it('flags a 15,000-seat estate with 400 P2 servers and 100 GB/day SecurityEvent', () => {
    const securityEvent: SourceEstimateRow = {
      source: {
        id: 'ws-dc',
        label: 'SecurityEvent',
        group: 'infrastructure',
        scaleBy: 'devices',
        isFree: false,
        p2Eligible: true,
      },
      gbPerDay: 100,
      logTier: 'analytics',
      retention: { analyticsDays: 90, totalDays: 90 },
      dailyCostUsd: 100 * STATIC_PRICING_BUNDLE.paygRateUsd,
      retentionMonthlyCostUsd: 0,
      analyticsRetentionUsd: 0,
      lakeRetentionUsd: 0,
    }
    const seats = 15_000
    const servers = 400
    const benefits = computeLicenceBenefits(
      [securityEvent],
      100,
      'e5',
      seats,
      true,
      servers,
      STATIC_PRICING_BUNDLE,
    )
    const classic = benefits.billableAnalyticsGbPerDay * STATIC_PRICING_BUNDLE.paygRateUsd * DAYS_PER_MONTH
    const isoc = computeIsocMonthly(
      [securityEvent],
      STATIC_PRICING_BUNDLE,
      { enabled: true, enrolledServers: servers },
    )
    const isocMonthly = isoc.totalExComputeUsd
    const isocWithP2 = Math.max(0, isoc.totalExComputeUsd - isoc.p2UnconfirmedSavingUsd)

    expect(benefits.defenderServersGrantGbPerDay).toBe(100)
    expect(classic).toBe(0)
    expect(isoc.p2UnconfirmedGrantGbPerDay).toBe(100)
    expect(isocMonthly).toBeGreaterThan(0)
    expect(isocWithP2).toBe(0)
    expect(p2AllowanceChangesTheCheaperSide(classic, isocMonthly, isocWithP2)).toBe(true)
    expect(isocMonthly).not.toBe(isocWithP2)
  })
})
