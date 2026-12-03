import { IngestionSummary } from '../utils/ingestion'
import { fmtCurrency, fmtRate } from '../utils/currency'
import { usePricing } from '../contexts/PricingContext'
import { splitIsocAnalyticsGb } from '../utils/tiers'
import { getTierDefinition } from '../data/logTiers'
import { BILLING_RULES, type AnalyticsBillingMode } from '../data/pricing'
import { formatUkDate } from '../utils/dates'
import { ISOC_ELIGIBLE_LICENCES_LABEL } from '../data/licenceBenefits'

interface IngestionSummaryBarProps {
  summary: IngestionSummary
  analyticsBilling?: AnalyticsBillingMode
}

export function IngestionSummaryBar({ summary, analyticsBilling = 'classic' }: IngestionSummaryBarProps) {
  const { pricing, fxRate, displayCurrency, eurRate, defenderIsocRateNote } = usePricing()
  const isocVolume = splitIsocAnalyticsGb(summary.rows)
  const isocSelected = analyticsBilling === 'defender-isoc'

  function fmt(usd: number, decimals = 0) {
    return fmtCurrency(usd, displayCurrency, fxRate, eurRate, decimals)
  }

  const dataLakeRateConverted = fmtCurrency(pricing.dataLakeRateUsd, displayCurrency, fxRate, eurRate, 2)
  const isocRateConverted = fmtRate(pricing.defenderIsocRateUsd, displayCurrency, fxRate, eurRate)
  const lakeFreeDays = getTierDefinition('data-lake').freeRetentionDays
  const lakeRetentionLabel = lakeFreeDays > 0
    ? `${lakeFreeDays}-day free retention`
    : 'no included free retention'

  if (summary.rows.length === 0) {
    return (
      <div className="mt-4 p-4 rounded-lg bg-dark border border-white/10">
        <p className="text-sm text-light/50 text-center">
          Select one or more log sources above to see your estimated daily ingestion.
        </p>
      </div>
    )
  }

  const hasDataLake = summary.dataLakeGbPerDay > 0
  const analyticsExtended = summary.analyticsExtendedRetentionMonthlyCostUsd
  const dataLakeMirror = summary.dataLakeMirrorRetentionMonthlyCostUsd
  const dataLakeNative = summary.dataLakeNativeRetentionMonthlyCostUsd
  const hasRetentionCost = analyticsExtended > 0 || dataLakeMirror > 0 || dataLakeNative > 0

  return (
    <div className="mt-4 space-y-3">
      {/* Row 1 — totals */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1 rounded-lg px-4 py-4 bg-dark text-light">
          <p className="text-[10px] font-semibold opacity-50 uppercase tracking-widest">Total</p>
          <p className="text-4xl font-bold font-mono mt-1 leading-none">{summary.totalGbPerDay.toFixed(2)}</p>
          <p className="text-xs opacity-50 mt-1">GB/day across all sources</p>
        </div>
        <div className="flex-1 rounded-lg px-4 py-4 bg-primary/10 border border-primary/30">
          <p className="text-[10px] font-semibold text-primary-text/60 uppercase tracking-widest">Free</p>
          <p className="text-4xl font-bold font-mono mt-1 leading-none text-primary-text">{summary.freeGbPerDay.toFixed(2)}</p>
          <p className="text-xs text-light/50 mt-1">GB/day no charge</p>
        </div>
        <div className="flex-1 rounded-lg px-4 py-4 bg-surface-raised border border-white/10">
          <p className="text-[10px] font-semibold text-light/60 uppercase tracking-widest">Daily cost</p>
          <p className="text-4xl font-bold font-mono mt-1 leading-none text-light">
            {fmt(summary.totalDailyCostUsd)}
          </p>
          <p className="text-xs text-light/60 mt-1">${summary.totalDailyCostUsd.toFixed(0)} USD · PAYG</p>
        </div>
      </div>

      {/* Row 2 — tier breakdown */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Analytics */}
        <div className={`rounded-lg px-4 py-4 bg-warning/10 border border-warning/30 ${summary.analyticsGbPerDay === 0 ? 'opacity-40' : ''}`}>
          <p className="text-[10px] font-semibold text-warning/70 uppercase tracking-widest">Analytics</p>
          <p className="text-3xl font-bold font-mono mt-1 leading-none text-warning">{summary.analyticsGbPerDay.toFixed(2)}</p>
          <p className="text-xs text-light/50 mt-1">GB/day</p>
          {isocSelected ? (
            <p className="text-xs text-primary-text mt-1.5">
              Defender ISOC {fmt(isocVolume.paidGbPerDay * pricing.defenderIsocRateUsd)}/day
              <span> · {isocRateConverted}/GB on additional data</span>
            </p>
          ) : (
            <p className="text-xs text-light/60 mt-1.5">
              {fmt(summary.analyticsDailyCostUsd)}/day
              <span> · commitment tiers apply</span>
            </p>
          )}
          {!isocSelected && (
            <p className="text-xs text-light/60 mt-1">
              Defender ISOC {isocRateConverted}/GB
              <span> · UK South price list has no commitment tiers</span>
            </p>
          )}
          <p className="text-[11px] text-light/60 mt-1 leading-snug">
            {ISOC_ELIGIBLE_LICENCES_LABEL} customers can use Defender ISOC; existing Sentinel customers can opt in from {formatUkDate(BILLING_RULES.defenderIsocOptInDate)}.
            Listed Defender for Endpoint, Identity and Office 365 data is not on this meter.
            CloudAppEvents are on Microsoft&apos;s included list, but Defender for Cloud Apps stays on the meter because this source also models unlisted Shadow IT discovery.
            Entra ID stays on the meter too: the included list names sign-in and Graph API audit tables, and this source also models directory audit and other sign-in tables that list does not name.
            There is no published split, so this figure is an upper bound.
          </p>
          {defenderIsocRateNote && (
            <p className="text-[11px] text-light/60 mt-1 leading-snug">{defenderIsocRateNote}</p>
          )}
        </div>

        {/* Data Lake */}
        <div className={`rounded-lg px-4 py-4 bg-primary/10 border border-primary/20 ${!hasDataLake ? 'opacity-40' : ''}`}>
          <p className="text-[10px] font-semibold text-primary-text/70 uppercase tracking-widest">Data Lake</p>
          <p className="text-3xl font-bold font-mono mt-1 leading-none text-primary-text">{summary.dataLakeGbPerDay.toFixed(2)}</p>
          <p className="text-xs text-light/50 mt-1">GB/day</p>
          <p className="text-xs text-light/50 mt-1.5">
            {fmt(summary.dataLakeDailyCostUsd)}/day · {dataLakeRateConverted}/GB · {lakeRetentionLabel}
          </p>
        </div>
      </div>

      {/* Row 3 — extended retention cost (only shown when non-zero) */}
      {hasRetentionCost && (
        <div className="rounded-lg px-4 py-3 bg-accent/20 border border-accent/40">
          <p className="text-xs font-medium text-light/70 uppercase tracking-wide mb-2">Extended retention</p>
          <div className="flex flex-col gap-2">
            {analyticsExtended > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-xs text-light/50">Analytics extended</span>
                <span className="text-sm font-bold font-mono text-light">{fmt(analyticsExtended, 2)}/mo</span>
              </div>
            )}
            {dataLakeMirror > 0 && (
              <div className={`flex items-center justify-between ${analyticsExtended > 0 ? 'pt-2 border-t border-accent/40' : ''}`}>
                <span className="text-xs text-light/50">Data Lake mirror</span>
                <span className="text-sm font-bold font-mono text-primary-text">{fmt(dataLakeMirror, 2)}/mo</span>
              </div>
            )}
            {dataLakeNative > 0 && (
              <div className={`flex items-center justify-between ${(analyticsExtended > 0 || dataLakeMirror > 0) ? 'pt-2 border-t border-accent/40' : ''}`}>
                <span className="text-xs text-light/50">Data Lake long-term</span>
                <span className="text-sm font-bold font-mono text-light">{fmt(dataLakeNative, 2)}/mo</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
