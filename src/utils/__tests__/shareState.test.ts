// @vitest-environment node
/**
 * A share link is user-editable input that lands directly in the pricing maths,
 * so these tests care as much about what gets rejected as what round-trips.
 */

import { describe, it, expect } from 'vitest'

import {
  encodeShareState,
  decodeShareState,
  DEFAULT_SHARE_STATE,
  SHARE_SCHEMA_VERSION,
  MIN_USERS,
  MAX_USERS,
  type ShareableState,
} from '../shareState'
import { DEFAULT_COMPUTE_CONFIG } from '../compute'

const fullState: ShareableState = {
  userCount: 2500,
  selectedIds: ['entra-id', 'mde', 'dns'],
  globalSize: 'L',
  activePresetId: 'pci-dss',
  mifidExtended: false,
  licence: 'e5',
  defenderEnabled: true,
  region: 'westeurope',
  displayCurrency: 'EUR',
  serverCounts: { 'ws-dc': 4, 'lx-web': 12 },
  serverLevels: { 'ws-dc': 'all' },
  deviceCounts: { dns: 6 },
  logTiers: { dns: 'data-lake', 'ws-dc': 'analytics' },
  retention: { 'entra-id': { analyticsDays: 365, totalDays: 365 } },
  selectedVariants: {},
  manualGbValues: {},
  sizeOverrides: { mde: 'XL' },
  compute: {
    graphEnabled: true,
    graphSchedule: 'weekly',
    graphBuildsPerMonth: 3,
    graphBuildMinutes: 8,
    graphQueriesPerMonth: 250,
    graphQueryMinutes: 2,
    graphBuildNotebookMinutes: 12,
    adiEnabled: true,
    adiPoolVCores: 80,
    adiInteractiveHoursPerMonth: 15,
    adiInteractiveSessionsPerMonth: 20,
    adiScheduledHoursPerMonth: 6,
  },
  analyticsBilling: 'classic',
  licensedSeats: null,
  p2Servers: null,
}

describe('share state round-trip', () => {
  it('restores every field it was given', () => {
    const decoded = decodeShareState(encodeShareState(fullState))
    expect(decoded).toEqual(fullState)
  })

  it('omits defaults, so a light configuration produces a short link', () => {
    const encoded = encodeShareState({ ...DEFAULT_SHARE_STATE, selectedIds: ['entra-id'] })
    // Version and the one non-default field only.
    expect(encoded).toBe(`v=${SHARE_SCHEMA_VERSION}&s=entra-id`)
  })

  it('a default state decodes back to the defaults', () => {
    const decoded = decodeShareState(encodeShareState(DEFAULT_SHARE_STATE))
    expect(decoded).toEqual(DEFAULT_SHARE_STATE)
  })

  it('keeps a realistic link short enough to paste', () => {
    const encoded = encodeShareState(fullState)
    expect(encoded.length).toBeLessThan(400)
  })

  it('round-trips a stated licensed-seat count and ignores a non-numeric one', () => {
    const encoded = encodeShareState({ ...DEFAULT_SHARE_STATE, licensedSeats: 400 })
    expect(encoded).toContain('ls=400')
    expect(decodeShareState(encoded)?.licensedSeats).toBe(400)
    expect(decodeShareState(`v=${SHARE_SCHEMA_VERSION}`)!.licensedSeats).toBeNull()
    expect(decodeShareState(`v=${SHARE_SCHEMA_VERSION}&ls=nope`)!.licensedSeats).toBeNull()
  })

  it('keeps Defender ISOC only for an eligible licence', () => {
    const encoded = encodeShareState({
      ...DEFAULT_SHARE_STATE,
      licence: 'e5',
      analyticsBilling: 'defender-isoc',
    })
    expect(encoded).toContain('ab=defender-isoc')
    expect(decodeShareState(encoded)?.analyticsBilling).toBe('defender-isoc')
    expect(decodeShareState(`v=${SHARE_SCHEMA_VERSION}&l=e7&ab=defender-isoc`)!.analyticsBilling).toBe('defender-isoc')
    expect(decodeShareState(`v=${SHARE_SCHEMA_VERSION}&l=e3&ab=defender-isoc`)!.analyticsBilling).toBe('classic')
    expect(decodeShareState(`v=${SHARE_SCHEMA_VERSION}&l=e5`)!.analyticsBilling).toBe('compare')
    expect(decodeShareState(`v=${SHARE_SCHEMA_VERSION}&l=e5&ab=classic`)!.analyticsBilling).toBe('classic')
    expect(decodeShareState(`v=${SHARE_SCHEMA_VERSION}&l=e3&ab=compare`)!.analyticsBilling).toBe('classic')
    expect(decodeShareState(`v=${SHARE_SCHEMA_VERSION}&l=e5-security&ab=defender-isoc`)!.analyticsBilling).toBe('classic')
    expect(decodeShareState(`v=${SHARE_SCHEMA_VERSION}&ab=free-money`)!.analyticsBilling).toBe('classic')
  })

  it('clamps licensed seats to the user count', () => {
    expect(decodeShareState(`v=${SHARE_SCHEMA_VERSION}&u=100&ls=500`)!.licensedSeats).toBe(100)
    expect(decodeShareState(`v=${SHARE_SCHEMA_VERSION}&u=100&ls=-5`)!.licensedSeats).toBe(0)
    expect(decodeShareState(`v=${SHARE_SCHEMA_VERSION}&u=100&ls=40`)!.licensedSeats).toBe(40)
  })
})

describe('share state rejects untrusted input', () => {
  it('returns null when there is no version', () => {
    expect(decodeShareState('u=1000&s=entra-id')).toBeNull()
  })

  it('returns null for a schema version this build does not understand', () => {
    // Better a fresh estimate than someone else's numbers reconstructed wrongly.
    expect(decodeShareState(`v=${SHARE_SCHEMA_VERSION + 1}&u=1000`)).toBeNull()
  })

  it('clamps a user count below the supported minimum', () => {
    expect(decodeShareState(`v=${SHARE_SCHEMA_VERSION}&u=-5000`)!.userCount).toBe(MIN_USERS)
  })

  it('clamps a user count above the supported maximum', () => {
    expect(decodeShareState(`v=${SHARE_SCHEMA_VERSION}&u=99999999`)!.userCount).toBe(MAX_USERS)
  })

  it('falls back to the default user count for a non-numeric value', () => {
    expect(decodeShareState(`v=${SHARE_SCHEMA_VERSION}&u=NaN`)!.userCount)
      .toBe(DEFAULT_SHARE_STATE.userCount)
  })

  it('drops source ids that do not exist', () => {
    const decoded = decodeShareState(`v=${SHARE_SCHEMA_VERSION}&s=entra-id,not-a-source,mde`)!
    expect(decoded.selectedIds).toEqual(['entra-id', 'mde'])
  })

  it('ignores an unknown region, size, licence, preset and currency', () => {
    const decoded = decodeShareState(
      `v=${SHARE_SCHEMA_VERSION}&r=mars&sz=XXL&l=e99&p=gdpr&c=BTC`,
    )!
    expect(decoded.region).toBe(DEFAULT_SHARE_STATE.region)
    expect(decoded.globalSize).toBe(DEFAULT_SHARE_STATE.globalSize)
    expect(decoded.licence).toBe(DEFAULT_SHARE_STATE.licence)
    expect(decoded.activePresetId).toBe(DEFAULT_SHARE_STATE.activePresetId)
    expect(decoded.displayCurrency).toBe(DEFAULT_SHARE_STATE.displayCurrency)
  })

  it('rejects a negative manual GB value rather than letting it subtract from the total', () => {
    const decoded = decodeShareState(`v=${SHARE_SCHEMA_VERSION}&mg=custom-app:-500`)!
    expect(decoded.manualGbValues['custom-app']).toBeUndefined()
  })

  it('rejects a NaN manual GB value', () => {
    const decoded = decodeShareState(`v=${SHARE_SCHEMA_VERSION}&mg=custom-app:NaN`)!
    expect(decoded.manualGbValues['custom-app']).toBeUndefined()
  })

  it('clamps an absurd manual GB value instead of trusting it', () => {
    const decoded = decodeShareState(`v=${SHARE_SCHEMA_VERSION}&mg=custom-app:1e12`)!
    expect(decoded.manualGbValues['custom-app']).toBeLessThanOrEqual(100000)
  })

  it('rejects a negative device count', () => {
    const decoded = decodeShareState(`v=${SHARE_SCHEMA_VERSION}&dc=dns:-4`)!
    expect(decoded.deviceCounts.dns).toBe(0)
  })

  it('rejects an unknown log tier', () => {
    const decoded = decodeShareState(`v=${SHARE_SCHEMA_VERSION}&lt=dns:quantum`)!
    expect(decoded.logTiers.dns).toBeUndefined()
  })

  it('rejects a collection level the workload does not define', () => {
    const decoded = decodeShareState(`v=${SHARE_SCHEMA_VERSION}&sl=ws-dc:nonsense`)!
    expect(decoded.serverLevels['ws-dc']).toBeUndefined()
  })

  it('caps retention days at the longest the Data Lake supports', () => {
    const decoded = decodeShareState(`v=${SHARE_SCHEMA_VERSION}&rt=entra-id:90~999999`)!
    expect(decoded.retention['entra-id']).toEqual({ analyticsDays: 90, totalDays: 4380 })
  })

  it('migrates a version 1 mirror of 365 days to Analytics 90 and total 365', () => {
    const decoded = decodeShareState('v=1&rd=entra-id:365')!
    expect(decoded.retention['entra-id']).toEqual({ analyticsDays: 90, totalDays: 365 })
  })

  it('migrates version 1 analytics-extended to the same number for both periods', () => {
    const decoded = decodeShareState('v=1&rs=analytics-extended&rd=entra-id:365')!
    expect(decoded.retention['entra-id']).toEqual({ analyticsDays: 365, totalDays: 365 })
  })

  it('migrates a version 1 lake-only table to zero Analytics days', () => {
    const decoded = decodeShareState('v=1&lt=dns:data-lake&rd=dns:365&st=dns:analytics-extended')!
    expect(decoded.retention.dns).toEqual({ analyticsDays: 0, totalDays: 365 })
  })

  it('survives malformed map entries without throwing', () => {
    expect(() =>
      decodeShareState(`v=${SHARE_SCHEMA_VERSION}&dc=nocolon,,:,dns:3`),
    ).not.toThrow()
    const decoded = decodeShareState(`v=${SHARE_SCHEMA_VERSION}&dc=nocolon,,:,dns:3`)!
    expect(decoded.deviceCounts.dns).toBe(3)
  })

  it('survives an entirely junk query string', () => {
    expect(() => decodeShareState('%%%&&&===')).not.toThrow()
  })
})

describe('compute config in share links', () => {
  it('round-trips every compute field', () => {
    const decoded = decodeShareState(encodeShareState(fullState))!
    expect(decoded.compute).toEqual(fullState.compute)
  })

  it('is omitted entirely when both meters are off, keeping links short', () => {
    const encoded = encodeShareState({ ...DEFAULT_SHARE_STATE, selectedIds: ['entra-id'] })
    expect(encoded).not.toContain('cp=')
  })

  it('falls back to defaults when the compute field is absent', () => {
    const decoded = decodeShareState(`v=${SHARE_SCHEMA_VERSION}&u=1000`)!
    expect(decoded.compute).toEqual(DEFAULT_COMPUTE_CONFIG)
  })

  it('rejects an unknown rebuild schedule', () => {
    // 'continuously' is not a schedule Microsoft offers.
    const decoded = decodeShareState(`v=${SHARE_SCHEMA_VERSION}&cp=1~continuously~1~5~0~1~10~0~32~0~0~0`)!
    expect(decoded.compute.graphSchedule).toBe(DEFAULT_COMPUTE_CONFIG.graphSchedule)
  })

  it('rejects a pool size that does not exist', () => {
    const decoded = decodeShareState(`v=${SHARE_SCHEMA_VERSION}&cp=0~daily~1~5~0~1~10~1~999~0~0~0`)!
    expect(decoded.compute.adiPoolVCores).toBe(DEFAULT_COMPUTE_CONFIG.adiPoolVCores)
  })

  it('clamps an absurd build duration rather than trusting it', () => {
    const decoded = decodeShareState(`v=${SHARE_SCHEMA_VERSION}&cp=1~daily~1~999999~0~1~10~0~32~0~0~0`)!
    expect(decoded.compute.graphBuildMinutes).toBeLessThanOrEqual(1440)
  })

  it('rejects negative activity counts', () => {
    const decoded = decodeShareState(`v=${SHARE_SCHEMA_VERSION}&cp=1~daily~-5~-5~-5~-5~-5~1~32~-5~-5~-5`)!
    const c = decoded.compute
    for (const n of [
      c.graphBuildsPerMonth, c.graphBuildMinutes, c.graphQueriesPerMonth,
      c.adiInteractiveHoursPerMonth, c.adiScheduledHoursPerMonth,
    ]) {
      expect(n).toBeGreaterThanOrEqual(0)
    }
  })

  it('survives a truncated compute field without throwing', () => {
    expect(() => decodeShareState(`v=${SHARE_SCHEMA_VERSION}&cp=1~daily`)).not.toThrow()
    const decoded = decodeShareState(`v=${SHARE_SCHEMA_VERSION}&cp=1~daily`)!
    expect(decoded.compute.graphEnabled).toBe(true)
    expect(Number.isFinite(decoded.compute.graphBuildMinutes)).toBe(true)
  })
})
