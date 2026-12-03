// @vitest-environment node
import { describe, it, expect } from 'vitest'
import {
  ISOC_DATA_EXPORT_USD_PER_GB,
  ISOC_DATA_RESTORE_USD_PER_GB_DAY,
  STATIC_PRICING_BUNDLE,
} from '../../data/pricing'
import { EMPTY_LAKE_USAGE, lakeUsageMonthlyUsd } from '../lakeUsage'

describe('lake query, jobs, export and restore', () => {
  const input = {
    ...EMPTY_LAKE_USAGE,
    lakeQueryGbPerMonth: 100,
    kqlJobScanGbPerMonth: 40,
    summaryRuleScanGbPerMonth: 10,
    kqlJobOutputGbPerMonth: 2,
    isocExportGbPerMonth: 10,
    isocRestoreGbDays: 5,
  }

  it('charges scans on the Sentinel query meter and output at pay-as-you-go', () => {
    const cost = lakeUsageMonthlyUsd(input, STATIC_PRICING_BUNDLE, false)
    expect(cost.queryUsd).toBeCloseTo(150 * STATIC_PRICING_BUNDLE.dataLakeQueryRateUsd, 2)
    expect(cost.outputIngestionUsd).toBeCloseTo(2 * STATIC_PRICING_BUNDLE.paygRateUsd, 2)
    expect(cost.exportUsd).toBeCloseTo(10 * ISOC_DATA_EXPORT_USD_PER_GB, 2)
    expect(cost.restoreUsd).toBeCloseTo(5 * ISOC_DATA_RESTORE_USD_PER_GB_DAY, 2)
    expect(ISOC_DATA_EXPORT_USD_PER_GB).toBe(0.12)
    expect(ISOC_DATA_RESTORE_USD_PER_GB_DAY).toBe(0.12)
  })

  it('uses the ISOC query meter and the ISOC ingestion meter when ISOC is selected', () => {
    const cost = lakeUsageMonthlyUsd(input, STATIC_PRICING_BUNDLE, true)
    expect(cost.queryUsd).toBeCloseTo(150 * STATIC_PRICING_BUNDLE.isoc.dataLakeQueryUsdPerGb, 2)
    expect(cost.outputIngestionUsd).toBeCloseTo(2 * STATIC_PRICING_BUNDLE.defenderIsocRateUsd, 2)
  })

  it('adds nothing when every field is zero', () => {
    expect(lakeUsageMonthlyUsd(EMPTY_LAKE_USAGE, STATIC_PRICING_BUNDLE, false).totalUsd).toBe(0)
  })
})
