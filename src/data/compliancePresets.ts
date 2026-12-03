import type { RetentionSetting } from './pricing'
import type { LogTierKey } from './logTiers'

export type CompliancePresetId =
  | 'custom'
  | 'iso27001'
  | 'nhs-dspt'
  | 'fca-general'
  | 'fca-mifid2'
  | 'pci-dss'

export interface CompliancePreset {
  id: CompliancePresetId
  label: string
  /** Short name for buttons/badges */
  shortLabel: string
  /** Regulatory note displayed below the selector when active */
  note: string
  /**
   * Analytics-tier sources: interactive days and total days.
   * A mirror keeps 90 days interactive and puts the rest in the lake.
   */
  analyticsRetention: RetentionSetting
  /** Data Lake tier sources. analyticsDays is 0. */
  dataLakeRetention: RetentionSetting
  /**
   * When true, a "Extend to 7 years" toggle is shown beside the preset.
   * Applies only to fca-mifid2; bumps the mirror total to 2,555 days.
   */
  hasExtensionToggle?: boolean
  /** Total days used when the extension toggle is on. Interactive overrides are left alone. */
  extensionTotalDays?: number
  /**
   * Per-source Analytics settings. MiFID keeps Entra ID and M365 Audit
   * interactive for two years, which is the Analytics maximum, and does not
   * add a lake tail: that is what the previous single-strategy preset did.
   * The two selects can add a tail if the customer wants the full five years.
   */
  perSourceRetention?: Partial<Record<string, RetentionSetting>>
}

export const COMPLIANCE_PRESETS: CompliancePreset[] = [
  {
    id: 'custom',
    label: 'Custom',
    shortLabel: 'Custom',
    note: '',
    analyticsRetention: { analyticsDays: 90, totalDays: 90 },
    dataLakeRetention: { analyticsDays: 0, totalDays: 30 },
  },
  {
    id: 'iso27001',
    label: 'ISO 27001',
    shortLabel: 'ISO 27001',
    note: 'ISO 27001 mandates no specific retention period. 12 months is the industry-standard minimum to demonstrate adequate incident investigation capability.',
    analyticsRetention: { analyticsDays: 90, totalDays: 365 },
    dataLakeRetention: { analyticsDays: 0, totalDays: 365 },
  },
  {
    id: 'nhs-dspt',
    label: 'NHS DSPT / NCSC CAF',
    shortLabel: 'NHS DSPT',
    // Neither DSPT nor CAF states a number; both use qualitative language. The
    // 12 months below is this tool's assumption, not a regulatory floor, and is
    // labelled as such so nobody cites it back to an auditor as a requirement.
    note: 'NHS DSPT requires logs to be retained for a "sufficient period" and searchable for malicious activity; NCSC CAF requires sufficient historical data for post-incident analysis. Neither specifies a period — 12 months is this tool\'s working assumption, aligned to the DSPT annual audit cycle.',
    analyticsRetention: { analyticsDays: 90, totalDays: 365 },
    dataLakeRetention: { analyticsDays: 0, totalDays: 365 },
  },
  {
    id: 'fca-general',
    label: 'FCA Regulated (General)',
    shortLabel: 'FCA',
    // The five-year rule in SYSC 9.1.2R is scoped to the MiFID business of
    // common platform firms — see the fca-mifid2 preset for that case. General
    // SYSC 9.1.1R requires only records "sufficient to enable the FCA to monitor
    // compliance" and sets no period. Asserting five years to a non-MiFID firm
    // (consumer credit, general insurance, payments) would have them buy
    // retention they are not required to hold.
    note: 'FCA SYSC 9.1.1R requires orderly records sufficient for the FCA to monitor compliance, but sets no specific period — the five-year rule in SYSC 9.1.2R applies to MiFID business only. Three years is a common industry baseline for incident and audit records. If you conduct MiFID business, use the MiFID II preset instead.',
    analyticsRetention: { analyticsDays: 90, totalDays: 1095 },
    dataLakeRetention: { analyticsDays: 0, totalDays: 1095 },
  },
  {
    id: 'fca-mifid2',
    label: 'FCA MiFID II',
    shortLabel: 'MiFID II',
    note: 'MiFID II Article 25 requires investment firms to retain records for five years (extendable to seven at FCA request). Hybrid approach: Entra ID and M365 Audit logs kept in Analytics extended retention for full KQL; all other sources mirrored to Data Lake for cost-effective 5-year storage.',
    analyticsRetention: { analyticsDays: 90, totalDays: 1825 },
    dataLakeRetention: { analyticsDays: 0, totalDays: 1825 },
    hasExtensionToggle: true,
    extensionTotalDays: 2555,
    perSourceRetention: {
      // Interactive cap is 730 days. These two stay there, with no lake tail,
      // matching the previous preset. A longer total is a choice in the selectors.
      'entra-id': { analyticsDays: 730, totalDays: 730 },
      'o365-audit': { analyticsDays: 730, totalDays: 730 },
    },
  },
  {
    id: 'pci-dss',
    label: 'PCI DSS 4.0',
    shortLabel: 'PCI DSS',
    note: 'PCI DSS 4.0 Requirement 10.5.1 mandates 12 months total retention with the most recent 3 months immediately available for analysis. Analytics sources receive 90-day retention; Data Lake sources receive 365 days for archive compliance.',
    analyticsRetention: { analyticsDays: 90, totalDays: 90 },
    dataLakeRetention: { analyticsDays: 0, totalDays: 365 },
  },
]

export const DEFAULT_PRESET_ID: CompliancePresetId = 'custom'

export function getPreset(id: CompliancePresetId): CompliancePreset {
  return COMPLIANCE_PRESETS.find(p => p.id === id)!
}

/**
 * Both retention numbers for one source under a preset.
 * The extension toggle lengthens the mirror and the lake-only total. Sources
 * with their own interactive setting keep it.
 */
export function presetRetentionSetting(
  preset: CompliancePreset,
  tier: LogTierKey,
  sourceId: string,
  extended: boolean,
): RetentionSetting {
  const extend = extended && preset.hasExtensionToggle && preset.extensionTotalDays !== undefined
  if (tier === 'data-lake') {
    const totalDays = extend ? preset.extensionTotalDays! : preset.dataLakeRetention.totalDays
    return { analyticsDays: 0, totalDays }
  }
  const override = preset.perSourceRetention?.[sourceId]
  if (override) return { analyticsDays: override.analyticsDays, totalDays: override.totalDays }
  const totalDays = extend ? preset.extensionTotalDays! : preset.analyticsRetention.totalDays
  const analyticsDays = Math.min(preset.analyticsRetention.analyticsDays, totalDays)
  return { analyticsDays, totalDays: Math.max(totalDays, analyticsDays) }
}
