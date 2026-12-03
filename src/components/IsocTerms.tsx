import { BILLING_RULES } from '../data/pricing'
import { formatUkDate } from '../utils/dates'

/**
 * The terms that come with Defender ISOC, shown with every ISOC figure so a
 * saving is never read without them. Facts are from Microsoft Learn as of
 * 2 December 2026; dates come from BILLING_RULES.
 * https://learn.microsoft.com/en-us/azure/sentinel/transition-existing-sentinel-deployment
 * https://learn.microsoft.com/en-us/defender-xdr/isoc-overview
 */
export function IsocTerms() {
  return (
    <div className="mt-3 rounded-lg border border-white/10 px-3 py-2.5">
      <p className="text-xs font-semibold text-light">Before opting in to Defender ISOC</p>
      <ul className="mt-1.5 space-y-1 text-xs text-light/60 leading-relaxed list-disc pl-4">
        <li>
          Core ISOC features are generally available. The opt-in for existing Sentinel customers and 90 days of
          included Defender retention are in preview, so terms may change.
        </li>
        <li>
          Customers without Sentinel can start on ISOC directly. The points below apply to existing Sentinel
          customers, who can opt in from {formatUkDate(BILLING_RULES.defenderIsocOptInDate)}.
        </li>
        <li>Opting in moves every Sentinel workspace in the tenant to ISOC. It can&apos;t be undone.</li>
        <li>
          Discounts negotiated for Sentinel don&apos;t carry over. ISOC has no commitment tiers, and the Microsoft 365
          benefit of 5 MB per user per day doesn&apos;t apply.
        </li>
        <li>
          If a workspace uses a dedicated cluster, ISOC usage doesn&apos;t count towards its commitment, and unused
          commitment is still charged.
        </li>
        <li>
          Tenants onboarded to the Sentinel data lake before{' '}
          {formatUkDate(BILLING_RULES.isocDataLakeOnboardingCutoffDate)} can&apos;t opt in yet.
        </li>
        <li>
          Keeping Defender data longer than 90 days starts at 180 days: one charge per GB covers the first 180 days,
          then retention is billed per GB per month.
        </li>
        <li>
          Microsoft hasn&apos;t said whether the Defender for Servers P2 allowance of 500 MB per server per day applies
          to ISOC, so it isn&apos;t applied here. The cost summary shows what it would be worth.
        </li>
        <li>
          Microsoft&apos;s ISOC overview still mentions 30 days of included retention during the preview. This estimate
          uses the 90 days on Microsoft&apos;s billing page, from{' '}
          {formatUkDate(BILLING_RULES.isocIncludedRetentionFromDate)}.
        </li>
      </ul>
    </div>
  )
}
