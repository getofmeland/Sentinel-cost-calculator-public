// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { BASIC_LOGS_RATE_USD_PER_GB, DAYS_PER_MONTH } from '../../data/pricing'
import { getTierDefinition } from '../../data/logTiers'
import { summariseIngestion } from '../ingestion'

describe('Basic logs in estimate mode', () => {
  it('prices a Basic source at the Basic rate and keeps it off the commitment tier', () => {
    expect(getTierDefinition('basic').rateUsdPerGb).toBe(BASIC_LOGS_RATE_USD_PER_GB)
    expect(getTierDefinition('basic').freeRetentionDays).toBe(30)
    const summary = summariseIngestion(
      new Set(['dns']),
      1000,
      { dns: 2 },
      { dns: 'basic' },
      {},
    )
    const row = summary.rows.find(r => r.source.id === 'dns')!
    expect(row.gbPerDay).toBeGreaterThan(0)
    expect(row.dailyCostUsd).toBeCloseTo(row.gbPerDay * BASIC_LOGS_RATE_USD_PER_GB, 2)
    expect(row.dailyCostUsd).toBeLessThan(row.gbPerDay * 5)
    expect(summary.basicGbPerDay).toBe(row.gbPerDay)
    expect(summary.analyticsGbPerDay).toBe(0)
    expect(summary.basicDailyCostUsd * DAYS_PER_MONTH).toBeGreaterThan(0)
  })
})
