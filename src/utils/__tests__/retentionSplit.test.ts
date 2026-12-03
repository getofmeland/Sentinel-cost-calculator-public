// @vitest-environment node
/**
 * Retention is two numbers per source: interactive Analytics days, then a total.
 * Classic bills Analytics days past 90 at the Log Analytics rate and the tail
 * as compressed lake storage. ISOC included Defender data at 90 / 365 pays
 * only that lake tail.
 */
import { describe, it, expect } from 'vitest'
import {
  ANALYTICS_RETENTION_OPTIONS,
  DATA_LAKE_COMPRESSION_RATIO,
  ISOC_DEFENDER_ANALYTICS_RETENTION_OPTIONS,
  STATIC_PRICING_BUNDLE,
} from '../../data/pricing'
import { retentionCostBreakdown, retentionCostUsd, summariseIngestion } from '../ingestion'
import { analyticsRetentionOptions, retentionFromLegacy } from '../retention'
import { computeIsocMonthly } from '../isoc'
import { DAYS_PER_MONTH } from '../../data/pricing'

describe('classic retention split', () => {
  it('bills 180 interactive days and 730 total as 90 Analytics days plus 550 compressed lake days', () => {
    const gbPerDay = 12
    const pricing = STATIC_PRICING_BUNDLE
    expect(pricing.analyticsExtendedRetentionRateUsd).toBe(0.13)
    expect(pricing.dataLakeRetentionRateUsd).toBe(0.024)
    expect(DATA_LAKE_COMPRESSION_RATIO).toBe(6)

    const expected = (gbPerDay * 90 * 0.13) + (gbPerDay / 6 * 550 * 0.024)
    const cost = retentionCostUsd(
      gbPerDay,
      { analyticsDays: 180, totalDays: 730 },
      'analytics',
      pricing,
    )
    expect(cost).toBeCloseTo(expected, 2)

    const parts = retentionCostBreakdown(
      gbPerDay,
      { analyticsDays: 180, totalDays: 730 },
      'analytics',
      pricing,
    )
    expect(parts.analyticsUsd).toBeCloseTo(gbPerDay * 90 * 0.13, 2)
    expect(parts.lakeUsd).toBeCloseTo(gbPerDay / 6 * 550 * 0.024, 2)
  })

  it('puts the two charges in separate summary lines for the same source', () => {
    const summary = summariseIngestion(
      new Set(['entra-id']),
      1000,
      {},
      { 'entra-id': 'analytics' },
      { 'entra-id': { analyticsDays: 180, totalDays: 730 } },
    )
    expect(summary.analyticsExtendedRetentionMonthlyCostUsd).toBeGreaterThan(0)
    expect(summary.dataLakeMirrorRetentionMonthlyCostUsd).toBeGreaterThan(0)
    expect(summary.retentionMonthlyCostUsd).toBeCloseTo(
      summary.analyticsExtendedRetentionMonthlyCostUsd + summary.dataLakeMirrorRetentionMonthlyCostUsd,
      2,
    )
  })
})

describe('legacy retention migration', () => {
  it('maps the three old shapes onto Analytics days and total days', () => {
    expect(retentionFromLegacy(365, 'analytics', 'analytics-extended')).toEqual({ analyticsDays: 365, totalDays: 365 })
    expect(retentionFromLegacy(365, 'analytics', 'data-lake-mirror')).toEqual({ analyticsDays: 90, totalDays: 365 })
    expect(retentionFromLegacy(365, 'data-lake', 'data-lake-mirror')).toEqual({ analyticsDays: 0, totalDays: 365 })
  })
})

describe('ISOC included Defender retention at 90 / 365', () => {
  it('charges only lake storage on 275 days, with no extended charge and no lake ingestion', () => {
    const gbPerDay = 30
    const result = computeIsocMonthly(
      [{
        source: { id: 'mde', isFree: false },
        gbPerDay,
        logTier: 'analytics',
        retention: { analyticsDays: 90, totalDays: 365 },
      }],
      STATIC_PRICING_BUNDLE,
    )
    const expected = (gbPerDay / 6) * 275 * 0.024
    expect(result.defenderRetentionUsd).toBeCloseTo(expected, 2)
    expect(result.defenderRetentionByKind.lakeTail).toBeCloseTo(expected, 2)
    expect(result.defenderRetentionByKind.extended).toBe(0)
    expect(result.dataLakeIngestionUsd).toBe(0)
    expect(result.ingestionUsd).toBe(0)
    expect(result.totalExComputeUsd).toBeCloseTo(expected, 2)
    expect(DAYS_PER_MONTH).toBeGreaterThan(0)
  })

  it('offers included Defender sources 90, 180, 365 and 730 days of Analytics retention under ISOC', () => {
    expect(ISOC_DEFENDER_ANALYTICS_RETENTION_OPTIONS).toEqual([90, 180, 365, 730])
    expect(analyticsRetentionOptions('mde', 'defender-isoc')).toEqual([90, 180, 365, 730])
    expect(analyticsRetentionOptions('dns', 'defender-isoc')).toEqual(ANALYTICS_RETENTION_OPTIONS)
    expect(analyticsRetentionOptions('mde', 'classic')).toEqual(ANALYTICS_RETENTION_OPTIONS)
  })
})
