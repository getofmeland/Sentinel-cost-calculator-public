import {
  ISOC_DATA_EXPORT_USD_PER_GB,
  ISOC_DATA_RESTORE_USD_PER_GB_DAY,
  type PricingBundle,
} from '../data/pricing'
import { round2 } from './round'

/** Optional lake and ISOC activity. Every field is zero until the user types one. */
export interface LakeUsageInput {
  /** Data lake queries, GB scanned per month */
  lakeQueryGbPerMonth: number
  /** Search jobs and KQL jobs, GB scanned per month */
  kqlJobScanGbPerMonth: number
  /** Rows those jobs write back, GB per month */
  kqlJobOutputGbPerMonth: number
  /** Summary rules, GB scanned per month */
  summaryRuleScanGbPerMonth: number
  /** Summary-rule output written back, GB per month */
  summaryRuleOutputGbPerMonth: number
  /** ISOC data export, GB per month */
  isocExportGbPerMonth: number
  /** ISOC restore, GB-days */
  isocRestoreGbDays: number
}

export const EMPTY_LAKE_USAGE: LakeUsageInput = {
  lakeQueryGbPerMonth: 0,
  kqlJobScanGbPerMonth: 0,
  kqlJobOutputGbPerMonth: 0,
  summaryRuleScanGbPerMonth: 0,
  summaryRuleOutputGbPerMonth: 0,
  isocExportGbPerMonth: 0,
  isocRestoreGbDays: 0,
}

export interface LakeUsageCost {
  queryUsd: number
  outputIngestionUsd: number
  exportUsd: number
  restoreUsd: number
  totalUsd: number
}

function qty(n: number): number {
  return Number.isFinite(n) && n > 0 ? n : 0
}

/**
 * Lake query, job scans and summary-rule scans are billed per GB scanned.
 * Under ISOC that is the ISOC data-lake query meter; otherwise the Sentinel one.
 * Output is ingestion: the ISOC pay-as-you-go meter when that billing is in
 * use, otherwise Analytics pay-as-you-go. Export and restore are the ISOC
 * meters either way, because that is the product those meters belong to.
 */
export function lakeUsageMonthlyUsd(
  input: LakeUsageInput,
  pricing: PricingBundle,
  isocBilling: boolean,
): LakeUsageCost {
  const queryRate = isocBilling ? pricing.isoc.dataLakeQueryUsdPerGb : pricing.dataLakeQueryRateUsd
  const outputRate = isocBilling ? pricing.defenderIsocRateUsd : pricing.paygRateUsd
  const scanned = qty(input.lakeQueryGbPerMonth) + qty(input.kqlJobScanGbPerMonth) + qty(input.summaryRuleScanGbPerMonth)
  const output = qty(input.kqlJobOutputGbPerMonth) + qty(input.summaryRuleOutputGbPerMonth)
  const queryUsd = round2(scanned * queryRate)
  const outputIngestionUsd = round2(output * outputRate)
  const exportUsd = round2(qty(input.isocExportGbPerMonth) * ISOC_DATA_EXPORT_USD_PER_GB)
  const restoreUsd = round2(qty(input.isocRestoreGbDays) * ISOC_DATA_RESTORE_USD_PER_GB_DAY)
  return {
    queryUsd,
    outputIngestionUsd,
    exportUsd,
    restoreUsd,
    totalUsd: round2(queryUsd + outputIngestionUsd + exportUsd + restoreUsd),
  }
}
