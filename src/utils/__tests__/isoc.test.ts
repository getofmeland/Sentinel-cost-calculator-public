// Defender ISOC retention and totals, pinned to Microsoft's own worked examples
// and to the UK South price list read on 2 December 2026.
// https://learn.microsoft.com/en-us/azure/sentinel/manage-table-tiers-retention-isoc#retention-pricing
import { describe, it, expect } from 'vitest'
import {
  billedDefenderAnalyticsDays,
  computeIsocMonthly,
  defenderRetentionShape,
  isocRetentionSetting,
  isocRetentionUsd,
  isocRetentionUsdPerGb,
  type IsocRow,
} from '../isoc'
import { DAYS_PER_MONTH, STATIC_ISOC_RATES, STATIC_PRICING_BUNDLE, type IsocRates } from '../../data/pricing'
import { getPreset } from '../../data/compliancePresets'
import { isocBillingAllowed, E5_QUALIFYING_LICENCES } from '../../data/licenceBenefits'
import { parseIsocRates, type AzurePriceItem } from '../../services/azurePricing'

/** The illustrative US dollar rates Microsoft uses in its examples. */
const MICROSOFT_EXAMPLE_RATES: IsocRates = {
  defenderExtendedRetentionUsdPerGb: 1.2,
  analyticsRetentionUsdPerGbMonth: 0.1,
  dataLakeIngestionUsdPerGb: 0.05 + 0.1,
  dataLakeStorageUsdPerGbMonth: 0.026,
  dataLakeQueryUsdPerGb: 0.005,
}

describe("Microsoft's worked examples", () => {
  it('Defender data, 180 days Analytics and 270 total: $1.213 per GB', () => {
    expect(isocRetentionUsdPerGb({ analyticsDays: 180, totalDays: 270 }, true, MICROSOFT_EXAMPLE_RATES))
      .toBeCloseTo(1.213, 6)
  })

  it('Defender data, 270 days Analytics and total: $1.50 per GB', () => {
    expect(isocRetentionUsdPerGb({ analyticsDays: 270, totalDays: 270 }, true, MICROSOFT_EXAMPLE_RATES))
      .toBeCloseTo(1.5, 6)
  })

  it('additional data, 180 days Analytics and 270 total: $0.313 per GB', () => {
    expect(isocRetentionUsdPerGb({ analyticsDays: 180, totalDays: 270 }, false, MICROSOFT_EXAMPLE_RATES))
      .toBeCloseTo(0.313, 6)
  })

  it('Data Lake tier only, 180 days: $0.176 per GB', () => {
    expect(isocRetentionUsdPerGb({ analyticsDays: 0, totalDays: 180 }, false, MICROSOFT_EXAMPLE_RATES))
      .toBeCloseTo(0.176, 6)
  })
})

describe('Defender retention on the UK South price list', () => {
  it('180 days Analytics, 365 total', () => {
    expect(isocRetentionUsdPerGb({ analyticsDays: 180, totalDays: 365 }, true, STATIC_ISOC_RATES))
      .toBeCloseTo(1.4646667, 6)
  })

  it('365 days Analytics and total', () => {
    expect(isocRetentionUsdPerGb({ analyticsDays: 365, totalDays: 365 }, true, STATIC_ISOC_RATES))
      .toBeCloseTo(2.18, 6)
  })

  it('90 days Analytics with a 365-day total is a lake tail, billed as storage only', () => {
    const setting = { analyticsDays: 90, totalDays: 365 }
    expect(defenderRetentionShape(setting)).toBe('lake-tail')
    // (365 - 90) / 30 days x (0.024 / 6) = 0.036666... per GB. Not lake ingestion.
    expect(isocRetentionUsdPerGb(setting, true, STATIC_ISOC_RATES)).toBeCloseTo(0.0366667, 6)
  })

  it('monthly cost at 30 GB/day kept 365 days on a mirror is lake storage on 275 days', () => {
    const monthly = isocRetentionUsd(30, { analyticsDays: 90, totalDays: 365 }, true, STATIC_ISOC_RATES)
    expect(monthly).toBe(33)
    expect(monthly).toBeCloseTo((30 / 6) * (365 - 90) * 0.024, 2)
  })

  it('costs nothing within the included 90 days', () => {
    expect(isocRetentionUsdPerGb({ analyticsDays: 90, totalDays: 90 }, true, STATIC_ISOC_RATES)).toBe(0)
    expect(isocRetentionUsd(10, { analyticsDays: 90, totalDays: 90 }, true, STATIC_ISOC_RATES)).toBe(0)
  })

  it('bills anything between 90 and 180 days as 180', () => {
    expect(billedDefenderAnalyticsDays(120)).toBe(180)
    expect(billedDefenderAnalyticsDays(90)).toBe(90)
    expect(billedDefenderAnalyticsDays(365)).toBe(365)
    expect(isocRetentionUsdPerGb({ analyticsDays: 120, totalDays: 120 }, true, STATIC_ISOC_RATES))
      .toBeCloseTo(1.44, 6)
  })

  it('monthly cost at 30 GB/day kept 180 days is the per-GB charge on a month of ingestion', () => {
    const monthly = isocRetentionUsd(30, { analyticsDays: 180, totalDays: 180 }, true, STATIC_ISOC_RATES)
    expect(monthly).toBeCloseTo(30 * DAYS_PER_MONTH * 1.44, 1)
  })
})

describe('mapping the calculator retention setting', () => {
  it('Analytics Extended keeps the data interactive for the whole period', () => {
    expect(isocRetentionSetting(365, 'analytics', 'analytics-extended')).toEqual({ analyticsDays: 365, totalDays: 365 })
  })

  it('Mirror keeps the included 90 days interactive, then the lake', () => {
    expect(isocRetentionSetting(365, 'analytics', 'data-lake-mirror')).toEqual({ analyticsDays: 90, totalDays: 365 })
  })

  it('a Data Lake tier table has no Analytics retention', () => {
    expect(isocRetentionSetting(365, 'data-lake', 'data-lake-mirror')).toEqual({ analyticsDays: 0, totalDays: 365 })
  })
})

const row = (
  id: string,
  gbPerDay: number,
  retentionDays: number,
  extra: Partial<IsocRow> = {},
): IsocRow => ({
  source: { id, isFree: false },
  gbPerDay,
  logTier: 'analytics',
  retentionStrategy: 'data-lake-mirror',
  retentionDays,
  ...extra,
})

describe('computeIsocMonthly', () => {
  it('bills additional data on the ISOC meter and leaves included Defender data off it', () => {
    const result = computeIsocMonthly([row('mde', 20, 90), row('third-party-firewall', 10, 90)], STATIC_PRICING_BUNDLE)
    expect(result.includedGbPerDay).toBe(20)
    expect(result.paidGbPerDay).toBe(10)
    expect(result.ingestionUsd).toBeCloseTo(10 * 2.88 * DAYS_PER_MONTH, 1)
    expect(result.defenderRetentionUsd).toBe(0)
  })

  it('charges Defender Extended Retention when Defender data is kept 180 days', () => {
    const result = computeIsocMonthly(
      [row('mde', 30, 180, { retentionStrategy: 'analytics-extended' })],
      STATIC_PRICING_BUNDLE,
    )
    // Previously billed at the Log Analytics rate from day 90: 30 x 90 x 0.13 = $351.
    expect(result.defenderRetentionUsd).toBeCloseTo(30 * DAYS_PER_MONTH * 1.44, 1)
    expect(result.defenderRetentionUsd).toBeGreaterThan(351 * 3.5)
  })

  it('prices other retention and lake on ISOC meters, not Sentinel ones', () => {
    const result = computeIsocMonthly(
      [
        row('third-party-firewall', 10, 180, { retentionStrategy: 'analytics-extended' }),
        row('nsg-flow', 6, 180, { logTier: 'data-lake' }),
      ],
      STATIC_PRICING_BUNDLE,
    )
    expect(result.otherRetentionByKind.analyticsExtended).toBeCloseTo(10 * 90 * 0.12, 2)
    expect(result.otherRetentionByKind.dataLakeNative).toBeCloseTo((6 / 6) * 180 * 0.024, 2)
    expect(result.dataLakeIngestionUsd).toBeCloseTo(6 * 0.18 * DAYS_PER_MONTH, 1)
  })

  it('reports the P2 allowance without applying it', () => {
    const result = computeIsocMonthly(
      [row('win-sec', 60, 90, { source: { id: 'win-sec', isFree: false, p2Eligible: true } })],
      STATIC_PRICING_BUNDLE,
      { enabled: true, enrolledServers: 200 },
    )
    expect(result.ingestionUsd).toBeCloseTo(60 * 2.88 * DAYS_PER_MONTH, 1)
    expect(result.p2UnconfirmedGrantGbPerDay).toBe(60)
    expect(result.p2UnconfirmedSavingUsd).toBeCloseTo(result.ingestionUsd, 1)
  })

  it('skips free sources entirely', () => {
    const result = computeIsocMonthly(
      [row('azure-activity', 5, 365, { source: { id: 'azure-activity', isFree: true } })],
      STATIC_PRICING_BUNDLE,
    )
    expect(result.totalExComputeUsd).toBe(0)
  })

  it('ISO 27001 mirror of included Defender data is storage only after 90 days', () => {
    const result = computeIsocMonthly(
      [row('mde', 30, getPreset('iso27001').analyticsRetentionDays, {
        retentionStrategy: getPreset('iso27001').analyticsRetentionStrategy,
      })],
      STATIC_PRICING_BUNDLE,
    )
    expect(isocRetentionSetting(
      getPreset('iso27001').analyticsRetentionDays,
      'analytics',
      getPreset('iso27001').analyticsRetentionStrategy,
    )).toEqual({ analyticsDays: 90, totalDays: 365 })
    expect(result.ingestionUsd).toBe(0)
    expect(result.dataLakeIngestionUsd).toBe(0)
    expect(result.defenderRetentionUsd).toBe(33)
    expect(result.defenderRetentionByKind.lakeTail).toBe(33)
    expect(result.defenderRetentionByKind.extended).toBe(0)
    expect(result.totalExComputeUsd).toBe(33)
  })

  it('a Data Lake tier table still pays ingestion, processing and storage', () => {
    const result = computeIsocMonthly(
      [row('nsg-flow', 6, 180, { logTier: 'data-lake' })],
      STATIC_PRICING_BUNDLE,
    )
    expect(isocRetentionUsdPerGb({ analyticsDays: 0, totalDays: 180 }, false, STATIC_ISOC_RATES))
      .toBeCloseTo(0.18 + (180 / 30) * (0.024 / 6), 6)
    expect(result.dataLakeIngestionUsd).toBeCloseTo(6 * 0.18 * DAYS_PER_MONTH, 1)
    expect(result.otherRetentionByKind.dataLakeNative).toBeCloseTo((6 / 6) * 180 * 0.024, 2)
    expect(result.totalExComputeUsd).toBeCloseTo(
      6 * 0.18 * DAYS_PER_MONTH + (6 / 6) * 180 * 0.024,
      1,
    )
  })
})

describe('parseIsocRates', () => {
  const isoc = (meterName: string, retailPrice: number): AzurePriceItem => ({
    meterName, retailPrice, unitOfMeasure: '1 GB', armRegionName: 'uksouth', productName: 'Microsoft Defender ISOC',
  })

  it('reads every ISOC meter from a full UK South list', () => {
    const { rates, complete } = parseIsocRates([
      isoc('Defender Extended Retention Analysis', 1.44),
      isoc('Analytics Logs Data Retention', 0.12),
      isoc('Data lake ingestion Data Processed', 0.06),
      isoc('Data processing Data Processed', 0.12),
      isoc('Data lake storage Data Stored', 0.024),
      isoc('Data lake query Data Analyzed', 0.006),
    ])
    expect(complete).toBe(true)
    expect(rates).toEqual(STATIC_ISOC_RATES)
  })

  it('ignores Sentinel and Log Analytics meters with the same names', () => {
    const { rates, complete } = parseIsocRates([
      { meterName: 'Analytics Logs Data Retention', retailPrice: 0.13, unitOfMeasure: '1 GB/Month', armRegionName: 'uksouth', productName: 'Log Analytics' },
    ])
    expect(complete).toBe(false)
    expect(rates.analyticsRetentionUsdPerGbMonth).toBe(STATIC_ISOC_RATES.analyticsRetentionUsdPerGbMonth)
  })

  it('falls back per meter when one is missing', () => {
    const { rates } = parseIsocRates([isoc('Defender Extended Retention Analysis', 1.2)])
    expect(rates.defenderExtendedRetentionUsdPerGb).toBe(1.2)
    expect(rates.dataLakeStorageUsdPerGbMonth).toBe(STATIC_ISOC_RATES.dataLakeStorageUsdPerGbMonth)
  })
})

describe('ISOC licences', () => {
  it('allows Defender Suite, E5 and E7 only', () => {
    expect(isocBillingAllowed('defender-suite')).toBe(true)
    expect(isocBillingAllowed('e5')).toBe(true)
    expect(isocBillingAllowed('e7')).toBe(true)
    expect(isocBillingAllowed('a5')).toBe(false)
    expect(isocBillingAllowed('e5-security')).toBe(false)
  })

  it('does not give Defender Suite the unconfirmed 5 MB grant', () => {
    expect(E5_QUALIFYING_LICENCES.has('defender-suite')).toBe(false)
  })
})
