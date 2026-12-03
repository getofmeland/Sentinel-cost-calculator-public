import { computeTierOptions, promoTierSignupOpen } from '../utils/tiers'
import { BILLING_RULES, type AnalyticsBillingMode } from '../data/pricing'
import { isocBillingAllowed, type M365Licence } from '../data/licenceBenefits'
import { IsocTerms } from './IsocTerms'
import { usePricing } from '../contexts/PricingContext'
import { TierTable } from './TierTable'
import { BreakevenChart } from './BreakevenChart'
import { formatUkDate } from '../utils/dates'
import { fmtCurrency } from '../utils/currency'
import type { IsocMonthly } from '../utils/isoc'
import { p2AllowanceChangesTheCheaperSide } from '../utils/billingComparison'

interface Props {
  /** Analytics GB after licence grants. Commitment tiers are sized on this. */
  analyticsGbPerDay: number
  /** Recommended classic total for the month, including lake, retention and compute */
  classicMonthlyUsd: number
  /** Label of the recommended classic commitment tier, or pay-as-you-go */
  classicTierLabel: string
  /** Defender ISOC total, P2 allowance not applied */
  isocMonthlyUsd: number
  /** Same total with the unconfirmed P2 allowance taken off */
  isocWithP2MonthlyUsd: number
  isoc: IsocMonthly
  /** Data Lake GB/day — excluded from commitment tier pricing */
  dataLakeGbPerDay?: number
  analyticsBilling: AnalyticsBillingMode
  licence: M365Licence
}

export function TierComparison({
  analyticsGbPerDay,
  classicMonthlyUsd,
  classicTierLabel,
  isocMonthlyUsd,
  isocWithP2MonthlyUsd,
  isoc,
  dataLakeGbPerDay = 0,
  analyticsBilling,
  licence,
}: Props) {
  const { pricing, fxRate, displayCurrency, eurRate } = usePricing()
  const isocEligible = isocBillingAllowed(licence)
  const comparing = isocEligible && analyticsBilling === 'compare'
  const isocOnly = isocEligible && analyticsBilling === 'defender-isoc'
  const options = computeTierOptions(analyticsGbPerDay, pricing, fxRate, promoTierSignupOpen())
  const difference = classicMonthlyUsd - isocMonthlyUsd
  const p2WouldFlip = p2AllowanceChangesTheCheaperSide(classicMonthlyUsd, isocMonthlyUsd, isocWithP2MonthlyUsd)

  function fmt(usd: number, decimals = 2) {
    return fmtCurrency(usd, displayCurrency, fxRate, eurRate, decimals)
  }

  return (
    <div className="bg-surface rounded-xl border border-white/10 shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-6 py-4 border-b border-white/10">
        <h2 className="text-lg font-semibold text-light">Commitment Tier Comparison</h2>
        <p className="text-sm text-light/50 mt-0.5">
          Compare PAYG and commitment tiers for your Analytics-tier ingestion volume.
          Data Lake logs are priced separately at a flat rate.
        </p>
        {dataLakeGbPerDay > 0 && (
          <p className="text-xs text-light/60 mt-1">
            <span className="font-medium">{dataLakeGbPerDay.toFixed(1)} GB/day</span> routed to Data Lake at ${pricing.dataLakeRateUsd.toFixed(2)}/GB — excluded from commitment tier pricing.
          </p>
        )}
      </div>

      {(comparing || isocOnly) && (
        <div className={`px-6 py-4 border-b border-white/10 grid gap-4 ${comparing ? 'lg:grid-cols-3' : ''}`}>
          {comparing && (
            <div>
              <h3 className="text-sm font-semibold text-light">Classic</h3>
              <p className="text-xs text-light/60 mt-1">{classicTierLabel}</p>
              <p className="text-2xl font-bold font-mono text-light mt-2">{fmt(classicMonthlyUsd, 0)}<span className="text-xs font-normal text-light/60">/mo</span></p>
            </div>
          )}
          <div>
            <h3 className="text-sm font-semibold text-light">Defender ISOC</h3>
            <p className="text-2xl font-bold font-mono text-light mt-2">{fmt(isocMonthlyUsd, 0)}<span className="text-xs font-normal text-light/60">/mo</span></p>
            <ul className="mt-2 space-y-1 text-xs text-light/60">
              <li className="flex justify-between gap-3"><span>Additional ingestion</span><span className="font-mono">{fmt(isoc.ingestionUsd, 0)}</span></li>
              <li className="flex justify-between gap-3"><span>Data Lake ingestion</span><span className="font-mono">{fmt(isoc.dataLakeIngestionUsd, 0)}</span></li>
              <li className="flex justify-between gap-3"><span>Defender retention</span><span className="font-mono">{fmt(isoc.defenderRetentionUsd, 0)}</span></li>
              <li className="flex justify-between gap-3"><span>Other retention</span><span className="font-mono">{fmt(isoc.otherRetentionUsd, 0)}</span></li>
            </ul>
            <p className="text-xs text-light/60 mt-2">
              {isoc.includedGbPerDay.toFixed(2)} GB/day included. {isoc.paidGbPerDay.toFixed(2)} GB/day on the ISOC meter.
            </p>
            <IsocTerms />
          </div>
          {comparing && (
            <div>
              <h3 className="text-sm font-semibold text-light">Difference</h3>
              <p className="text-2xl font-bold font-mono text-light mt-2">
                {fmt(Math.abs(difference), 0)}
                <span className="text-xs font-normal text-light/60">/mo</span>
              </p>
              <p className="text-xs text-light/60 mt-1">
                {Math.abs(difference) < 0.01
                  ? 'The two totals match.'
                  : difference > 0
                    ? 'Defender ISOC is lower.'
                    : 'Classic Sentinel is lower.'}
              </p>
              {p2WouldFlip && (
                <p className="mt-3 rounded-md border border-accent/40 bg-accent/10 px-3 py-2 text-xs text-light/80">
                  <span className="font-semibold text-accent-text">P2 allowance unconfirmed.</span>{' '}
                  Applying the 500 MB per server would change which is cheaper.
                  ISOC is {fmt(isocMonthlyUsd, 0)} without it and {fmt(isocWithP2MonthlyUsd, 0)} if it covers the ISOC meter.
                  Microsoft has not said whether it does, so the total above leaves it off.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {!isocOnly && (
        <>
          {comparing && (
            <div className="px-6 pt-4">
              <h3 className="text-sm font-semibold text-light">Classic Sentinel: commitment tiers</h3>
            </div>
          )}
          <TierTable options={options} billableGbPerDay={analyticsGbPerDay} />
        </>
      )}

      {!isocOnly && (
      <div className="px-6 py-4 border-t border-white/10">
        <h3 className="text-sm font-semibold text-light mb-3">Cost vs. Volume</h3>
        <BreakevenChart billableGbPerDay={analyticsGbPerDay} dataLakeGbPerDay={dataLakeGbPerDay} />
      </div>
      )}

      {!isocOnly && (
      <div className="px-6 pb-5 text-xs text-light/60 space-y-1">
        <p>
          Commitment tiers are billed every day, so a quiet day still pays the full commitment.
          This estimate uses average volume.
        </p>
        {options.some(o => o.isRecommended && !o.isPayg && o.tier?.gbPerDay === 50) && (
          <p>
            The 50 GB tier is recommended. New sign-ups close on {formatUkDate(BILLING_RULES.promoTierSignupDeadline)}.
            A quote issued in December will not hold if the customer signs up in January.
          </p>
        )}
        <p>
          * The 50 GB/day tier is a public preview promotion. New sign-ups close on{' '}
          {formatUkDate(BILLING_RULES.promoTierSignupDeadline)}. It is not available to new sign-ups after that
          date, and it stays listed for customers who already hold it. Those customers keep the promotional
          price until {formatUkDate(BILLING_RULES.promoTierExpiryDate)}. The smallest new commitment after
          sign-ups close is {BILLING_RULES.minimumTierWithoutPromoGbPerDay} GB/day.
        </p>
        <p>
          ** Commitment tier changes require a {BILLING_RULES.downgradeWaitDays}-day wait before downgrading.
          Overage above a committed tier is billed at the same discounted tier rate.
        </p>
      </div>
      )}
    </div>
  )
}
