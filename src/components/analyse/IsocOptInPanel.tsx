import { useState } from 'react'
import { BILLING_RULES } from '../../data/pricing'
import { formatUkDate } from '../../utils/dates'
import { fmtCurrency } from '../../utils/currency'
import { usePricing } from '../../contexts/PricingContext'
import {
  compareIsocOptIn,
  ISOC_DEFENDER_ANALYTICS_DAY_OPTIONS,
  type IsocDefenderAnalyticsDays,
} from '../../utils/isocOptIn'
import type { UsageRow } from '../../utils/usageParser'

interface Props {
  rows: UsageRow[]
  /** Classic monthly total after the commitment tier and the grants. */
  todayAfterTierAndGrantsUsd: number
}

export function IsocOptInPanel({ rows, todayAfterTierAndGrantsUsd }: Props) {
  const { pricing, displayCurrency, fxRate, eurRate } = usePricing()
  const [defenderAnalyticsDays, setDefenderAnalyticsDays] = useState<IsocDefenderAnalyticsDays>(90)
  const [discountPercent, setDiscountPercent] = useState(0)
  const [dedicatedCluster, setDedicatedCluster] = useState(false)
  const [dataLakeBeforeCutoff, setDataLakeBeforeCutoff] = useState(false)

  const result = compareIsocOptIn(rows, todayAfterTierAndGrantsUsd, {
    defenderAnalyticsDays,
    discountPercent,
    dedicatedCluster,
    dataLakeOnboardedBeforeCutoff: dataLakeBeforeCutoff,
  }, pricing)

  const fmt = (usd: number) => fmtCurrency(Math.abs(usd), displayCurrency, fxRate, eurRate, 0)
  const headline = result.blocked
    ? 'This tenant cannot opt in yet.'
    : result.monthlyDifferenceUsd > 0
      ? `Opting in would save ${fmt(result.monthlyDifferenceUsd)} a month.`
      : result.monthlyDifferenceUsd < 0
        ? `Opting in would cost ${fmt(result.monthlyDifferenceUsd)} more a month.`
        : 'Opting in would not change the monthly total.'

  return (
    <div className="bg-surface rounded-xl border border-white/10 px-6 py-4 space-y-4">
      <div>
        <p className="text-sm font-semibold text-light">Defender ISOC opt-in</p>
        <p className="text-xs text-light/60 mt-0.5 max-w-2xl">
          Included Defender tables leave the paid meter and pay only retention beyond 90 days.
          Everything else moves to the ISOC meter, with no commitment tier, no E5 grant and no discount.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="block text-xs font-medium text-light/80 mb-1">
            Defender Analytics retention after opting in
          </span>
          <select
            value={defenderAnalyticsDays}
            onChange={e => setDefenderAnalyticsDays(Number(e.target.value) as IsocDefenderAnalyticsDays)}
            className="w-full sm:w-40 px-2 py-1.5 text-sm rounded-md bg-surface-raised border border-white/15 text-light focus:outline-none focus:ring-2 focus:ring-primary"
          >
            {ISOC_DEFENDER_ANALYTICS_DAY_OPTIONS.map(days => (
              <option key={days} value={days}>{days} days</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="block text-xs font-medium text-light/80 mb-1">Negotiated discount (%)</span>
          <input
            type="number"
            min={0}
            max={100}
            value={discountPercent}
            onChange={e => setDiscountPercent(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
            className="w-full sm:w-32 px-2 py-1.5 text-sm rounded-md bg-surface-raised border border-white/15 text-light font-mono focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <span className="block text-[11px] text-light/60 mt-1">Applied to today's classic bill only.</span>
        </label>
        <label className="flex items-start gap-2 text-xs text-light/80">
          <input
            type="checkbox"
            checked={dedicatedCluster}
            onChange={e => setDedicatedCluster(e.target.checked)}
            className="mt-0.5 accent-primary"
          />
          This workspace is on a dedicated cluster
        </label>
        <label className="flex items-start gap-2 text-xs text-light/80">
          <input
            type="checkbox"
            checked={dataLakeBeforeCutoff}
            onChange={e => setDataLakeBeforeCutoff(e.target.checked)}
            className="mt-0.5 accent-primary"
          />
          Onboarded to the data lake before {formatUkDate(BILLING_RULES.isocDataLakeOnboardingCutoffDate)}
        </label>
      </div>

      {result.blocked && (
        <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-light/80" role="alert">
          Tenants onboarded to the Sentinel data lake before {formatUkDate(BILLING_RULES.isocDataLakeOnboardingCutoffDate)} cannot opt in yet.
          The comparison below is what it would cost once that block lifts. It is not a saving you can take today.
        </p>
      )}

      <p className="text-sm font-semibold text-light">{headline}</p>
      <p className="text-xs text-light/60">
        Today {fmt(result.todayMonthlyUsd)} a month, after the tier, the grants and the discount.
        Defender ISOC {fmt(result.isocMonthlyUsd)} a month.
        {result.includedGbPerDay.toFixed(2)} GB/day included, {result.otherGbPerDay.toFixed(2)} GB/day on the ISOC meter.
      </p>

      <div>
        <p className="text-xs font-semibold text-light">Before you opt in</p>
        <ul className="mt-1.5 space-y-1 text-xs text-light/60 leading-relaxed list-disc pl-4">
          <li>Opting in is permanent and tenant-wide. Every Sentinel workspace moves, and it cannot be undone.</li>
          <li>Update detections, workbooks and automation that read workspace copies of Defender tables before stopping that ingestion.</li>
          <li>A dedicated cluster commitment keeps billing. ISOC usage does not count towards it{dedicatedCluster ? ', and this workspace has one' : ''}.</li>
        </ul>
      </div>
    </div>
  )
}
