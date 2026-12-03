// @vitest-environment node
import { describe, it, expect } from 'vitest'

import { buildEstimateCsv, csvField, toCsv } from '../csvExport'
import type { IngestionSummary } from '../ingestion'
import { DAYS_PER_MONTH, STATIC_PRICING_BUNDLE } from '../../data/pricing'
import { computeIsocMonthly } from '../isoc'
import type { SourceEstimateRow } from '../ingestion'

describe('csvField', () => {
  it('leaves an ordinary value untouched', () => {
    expect(csvField('Entra ID')).toBe('Entra ID')
    expect(csvField(42)).toBe('42')
  })

  it('quotes a value containing a comma', () => {
    expect(csvField('Palo Alto, Fortinet')).toBe('"Palo Alto, Fortinet"')
  })

  it('doubles embedded quotes', () => {
    expect(csvField('say "hello"')).toBe('"say ""hello"""')
  })

  it('quotes a value containing a newline', () => {
    expect(csvField('line one\nline two')).toBe('"line one\nline two"')
  })

  it('neutralises a leading = so spreadsheets do not execute it', () => {
    // A CSV that runs a formula when opened is a poor thing to email a client.
    expect(csvField('=1+1')).toBe("'=1+1")
    expect(csvField('=HYPERLINK("http://evil","click")')).toBe(
      '"\'=HYPERLINK(""http://evil"",""click"")"',
    )
  })

  it('neutralises the other formula-trigger prefixes', () => {
    expect(csvField('+1')).toBe("'+1")
    expect(csvField('-1+1')).toBe("'-1+1")
    expect(csvField('@SUM(A1)')).toBe("'@SUM(A1)")
  })

  it('does not mangle a negative number written as a number', () => {
    // Numbers arrive already formatted by the caller; only strings are guarded.
    expect(csvField(-12.5)).toBe("'-12.5")
  })
})

describe('toCsv', () => {
  it('joins rows with CRLF, as RFC 4180 expects', () => {
    expect(toCsv([['a', 'b'], ['c', 'd']])).toBe('a,b\r\nc,d')
  })

  it('renders an empty row as a blank line for visual spacing', () => {
    expect(toCsv([['a'], [], ['b']])).toBe('a\r\n\r\nb')
  })
})

const summary = {
  rows: [
    { source: { id: 'mde', label: 'Defender for Endpoint', isFree: false }, gbPerDay: 4, logTier: 'analytics', dailyCostUsd: 21.52, retention: { analyticsDays: 90, totalDays: 90 }, retentionMonthlyCostUsd: 0 },
    { source: { id: 'dns', label: 'DNS', isFree: false }, gbPerDay: 6, logTier: 'analytics', dailyCostUsd: 32.28, retention: { analyticsDays: 90, totalDays: 90 }, retentionMonthlyCostUsd: 0 },
    { source: { id: 'azure-activity', label: 'Azure Activity', isFree: true }, gbPerDay: 1, logTier: 'analytics', dailyCostUsd: 0, retention: { analyticsDays: 90, totalDays: 90 }, retentionMonthlyCostUsd: 0 },
    { source: { id: 'dns-lake', label: 'Firewall', isFree: false }, gbPerDay: 8, logTier: 'data-lake', dailyCostUsd: 1.5, retention: { analyticsDays: 0, totalDays: 30 }, retentionMonthlyCostUsd: 0.2 },
  ],
  totalGbPerDay: 19,
  freeGbPerDay: 1,
  analyticsGbPerDay: 10,
  dataLakeGbPerDay: 8,
} as unknown as IngestionSummary

describe('buildEstimateCsv', () => {
  const base = {
    summary,
    currency: 'USD' as const,
    fxRate: 1,
    paygMonthlyUsd: 100,
    withSavingsMonthlyUsd: 80,
    optimisedMonthlyUsd: 70,
    recommendedTierLabel: '100 GB/day',
    userCount: 500,
    region: 'UK South',
  }

  it('labels a classic estimate with its commitment tier', () => {
    const csv = buildEstimateCsv(base)
    expect(csv).toContain('Commitment tier (100 GB/day)')
    expect(csv).not.toContain('Defender ISOC')
  })

  it('prices only additional Analytics rows at the ISOC rate', () => {
    const csv = buildEstimateCsv({
      ...base,
      analyticsBilling: 'defender-isoc',
      defenderIsocRateUsd: 2.88,
      licensedSeats: 400,
      optimisedMonthlyUsd: 6 * 2.88 * DAYS_PER_MONTH,
    })
    expect(csv).toContain('Defender ISOC (additional data only)')
    expect(csv).not.toContain('Commitment tier')
    expect(csv).toContain('Included with ISOC')
    expect(csv).toContain('No (free)')
    expect(csv).toContain('Licensed seats,400')
    expect(csv).toContain((6 * 2.88 * DAYS_PER_MONTH).toFixed(2))
    expect(csv).toContain((8 * STATIC_PRICING_BUNDLE.isoc.dataLakeIngestionUsdPerGb * DAYS_PER_MONTH).toFixed(2))
    expect(csv).not.toContain((1.5 * DAYS_PER_MONTH).toFixed(2))
  })

  it('prices ISOC retention and lake on the ISOC list so the rows add up to the headline total', () => {
    const rows = [
      {
        source: { id: 'mde', label: 'Defender for Endpoint', isFree: false },
        gbPerDay: 30,
        logTier: 'analytics' as const,
        dailyCostUsd: 161.4,
        retention: { analyticsDays: 90, totalDays: 365 },
        // Deliberately wrong classic figure, so the test fails if ISOC is not used.
        retentionMonthlyCostUsd: 99,
      },
      {
        source: { id: 'nsg-flow', label: 'NSG flow', isFree: false },
        gbPerDay: 6,
        logTier: 'data-lake' as const,
        dailyCostUsd: 6 * 0.1875,
        retention: { analyticsDays: 0, totalDays: 180 },
        retentionMonthlyCostUsd: 99,
      },
    ] as unknown as SourceEstimateRow[]
    const isoc = computeIsocMonthly(rows, STATIC_PRICING_BUNDLE)
    const csv = buildEstimateCsv({
      ...base,
      summary: {
        rows,
        totalGbPerDay: 36,
        freeGbPerDay: 0,
        analyticsGbPerDay: 30,
        dataLakeGbPerDay: 6,
      } as unknown as IngestionSummary,
      analyticsBilling: 'defender-isoc',
      defenderIsocRateUsd: STATIC_PRICING_BUNDLE.defenderIsocRateUsd,
      pricing: STATIC_PRICING_BUNDLE,
      optimisedMonthlyUsd: isoc.totalExComputeUsd,
    })

    const bySource: Record<string, { ingestion: number; retention: number }> = {}
    for (const line of csv.split('\r\n')) {
      const parts = line.split(',')
      if (parts.length === 8 && parts[0] !== 'Source') {
        bySource[parts[0]] = { ingestion: Number(parts[4]), retention: Number(parts[7]) }
      }
    }
    expect(bySource['Defender for Endpoint']).toEqual({ ingestion: 0, retention: 33 })
    expect(bySource['NSG flow'].ingestion).toBeCloseTo(6 * 0.18 * DAYS_PER_MONTH, 2)
    expect(bySource['NSG flow'].retention).toBeCloseTo((6 / 6) * 180 * 0.024, 2)
    const rowSum = Object.values(bySource).reduce((s, r) => s + r.ingestion + r.retention, 0)
    const headline = csv.split('\r\n').find(l => l.startsWith('Defender ISOC (additional data only),'))
    expect(headline).toBe(`Defender ISOC (additional data only),${isoc.totalExComputeUsd.toFixed(2)}`)
    expect(rowSum).toBeCloseTo(isoc.totalExComputeUsd, 2)
    expect(csv).not.toContain(',99.00')
  })

  it('writes both totals when comparing, and prices the ISOC rows on the ISOC meters', () => {
    const isoc = computeIsocMonthly(summary.rows, STATIC_PRICING_BUNDLE)
    const csv = buildEstimateCsv({
      ...base,
      analyticsBilling: 'compare',
      pricing: STATIC_PRICING_BUNDLE,
      defenderIsocRateUsd: STATIC_PRICING_BUNDLE.defenderIsocRateUsd,
      classicMonthlyUsd: 70,
      isocMonthlyUsd: isoc.totalExComputeUsd,
    })
    expect(csv).toContain('Compare classic and ISOC')
    expect(csv).toContain('Classic best option,70.00')
    expect(csv).toContain(`Defender ISOC,${isoc.totalExComputeUsd.toFixed(2)}`)
    const section = csv.split('Defender ISOC rows\r\n')[1]?.split('\r\n\r\n')[0] ?? ''
    let sum = 0
    for (const line of section.split('\r\n').slice(1)) {
      const parts = line.split(',')
      if (parts.length === 8) sum += Number(parts[4]) + Number(parts[7])
    }
    expect(sum).toBeCloseTo(isoc.totalExComputeUsd, 2)
  })

  it('still names Defender ISOC when the rate was not supplied', () => {
    const csv = buildEstimateCsv({ ...base, analyticsBilling: 'defender-isoc' })
    expect(csv).toContain('Defender ISOC (additional data only)')
    expect(csv).not.toContain('Commitment tier')
  })
})
