import { ServerWorkload } from '../data/serverWorkloads'
import { TshirtSize, getSizeMultiplier, interpolateRange } from '../data/tshirtSizes'
import { LogTierKey } from '../data/logTiers'
import { PricingBundle, LogSourceGroup, type RetentionSetting } from '../data/pricing'
import { getDefaultTier } from '../data/tierPlacement'
import { SourceEstimateRow, retentionCostBreakdown } from './ingestion'
import { resolveRetention } from './retention'
import { round2 } from './round'

export function computeServerWorkloadRows(
  workloads: ServerWorkload[],
  counts: Record<string, number>,
  levels: Record<string, string>,
  sizeOverrides: Record<string, TshirtSize>,
  globalSize: TshirtSize,
  logTiers: Record<string, LogTierKey>,
  retention: Record<string, RetentionSetting>,
  pricing: PricingBundle,
): SourceEstimateRow[] {
  const rows: SourceEstimateRow[] = []

  for (const workload of workloads) {
    const count = counts[workload.id] ?? 0
    if (count <= 0) continue

    // Collection level
    const levelId = levels[workload.id] ?? workload.defaultLevel
    const level = workload.collectionLevels.find(l => l.id === levelId) ?? workload.collectionLevels[0]

    // T-shirt size multiplier (per-workload override or global)
    const multiplier = getSizeMultiplier(sizeOverrides[workload.id] ?? globalSize)

    // GB/day
    const gbPerServerPerDay = interpolateRange(
      level.gbPerServerPerDay.min,
      level.gbPerServerPerDay.max,
      multiplier,
    )
    const gbPerDay = round2(gbPerServerPerDay * count)

    // Log tier. Falls back to the placement recommendation rather than always
    // Analytics, so ws-print and lx-general land on Data Lake as tierPlacement.ts
    // intends. Those recommendations previously could never take effect.
    const recommended = getDefaultTier(workload.id)
    const logTier: LogTierKey =
      (logTiers[workload.id] as LogTierKey | undefined) ??
      (recommended === 'data-lake' ? 'data-lake' : 'analytics')

    // Daily cost
    const logTierRate = logTier === 'data-lake'
      ? pricing.dataLakeRateUsd
      : logTier === 'basic'
        ? pricing.basicLogsRateUsd
        : pricing.paygRateUsd
    const dailyCostUsd = round2(gbPerDay * logTierRate)

    // Retention — shares summariseIngestion's implementation so the two cannot
    // drift apart, and so the free window comes from the tier definition.
    const selectedRetention = resolveRetention(retention[workload.id], logTier)
    const cost = retentionCostBreakdown(gbPerDay, selectedRetention, logTier, pricing)

    rows.push({
      source: {
        id: workload.id,
        label: workload.name,
        group: 'infrastructure' as LogSourceGroup,
        scaleBy: 'devices',
        isFree: false,
        p2Eligible: workload.p2Eligible,
      },
      gbPerDay,
      logTier,
      retention: selectedRetention,
      dailyCostUsd,
      retentionMonthlyCostUsd: cost.totalUsd,
      analyticsRetentionUsd: cost.analyticsUsd,
      lakeRetentionUsd: cost.lakeUsd,
    })
  }

  return rows
}
