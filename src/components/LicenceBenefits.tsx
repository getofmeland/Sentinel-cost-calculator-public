import { useState } from 'react'
import {
  LICENCES,
  M365Licence,
  LicenceDefinition,
  ALWAYS_FREE_SOURCES,
  E5_DATA_GRANT_GB_PER_USER_PER_DAY,
  E5_GRANT_ELIGIBLE_SOURCE_IDS,
  E5_QUALIFYING_LICENCES,
  DEFENDER_SERVERS_FREE_GB_PER_SERVER_PER_DAY,
  SECURITY_COPILOT_LICENCES,
  SECURITY_COPILOT_SCUS_PER_THOUSAND_LICENCES,
  SECURITY_COPILOT_MONTHLY_CAP_SCUS,
  includedSecurityCopilotScus,
  ISOC_ELIGIBLE_LICENCES_LABEL,
  isocBillingAllowed,
} from '../data/licenceBenefits'
import type { AnalyticsBillingMode } from '../data/pricing'
import { computeLicenceBenefits } from '../utils/licenceBenefits'
import { SourceEstimateRow } from '../utils/ingestion'
import { fmtCurrency } from '../utils/currency'
import { usePricing } from '../contexts/PricingContext'

interface Props {
  rows: SourceEstimateRow[]
  analyticsGbPerDay: number
  /** Seats the grant maths actually uses — licensedSeats when stated, else totalUsers */
  userCount: number
  /** Null when the user has not stated a seat count */
  licensedSeats: number | null
  onLicensedSeatsChange: (n: number | null) => void
  /** Total user count, shown as the fallback the grant is assuming */
  totalUsers: number
  licence: M365Licence
  onLicenceChange: (l: M365Licence) => void
  defenderEnabled: boolean
  onDefenderEnabledChange: (v: boolean) => void
  totalEnrolledServers: number
  windowsServerGbPerDay: number
  linuxServerGbPerDay: number
  analyticsBilling: AnalyticsBillingMode
  onAnalyticsBillingChange: (mode: AnalyticsBillingMode) => void
  /** Null uses the server counts from the ingestion tab */
  p2ServerOverride: number | null
  onP2ServerOverrideChange: (n: number | null) => void
  /** Recommended tier rate. The "you save" figures use this, not pay-as-you-go. */
  valuationRateUsd?: number
}

function formatScus(n: number): string {
  const rounded = Math.round(n * 10) / 10
  return Number.isInteger(rounded)
    ? rounded.toLocaleString('en-GB')
    : rounded.toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

// ─── Licence card ─────────────────────────────────────────────────────────────

function LicenceCard({
  lic,
  selected,
  onClick,
}: {
  lic: LicenceDefinition
  selected: boolean
  onClick: () => void
}) {
  const isNone = lic.id === 'none'
  const isE5 = lic.id === 'e5'
  const filledCount = isNone ? 0 : lic.id === 'e3' ? 1 : lic.id === 'e5-security' ? 3 : 4

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={[
        'relative text-left px-3 py-3 rounded-lg border-2 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1',
        selected
          ? 'border-primary bg-primary/[0.06] shadow-sm'
          : 'border-white/10 bg-surface hover:border-white/20',
      ].join(' ')}
    >
      {isE5 && (
        <span className="absolute -top-2 right-2 bg-accent text-dark text-[10px] font-bold px-1.5 py-0.5 rounded">
          Recommended
        </span>
      )}

      <div className="flex gap-0.5 mb-2" aria-hidden="true">
        {[0, 1, 2, 3].map(i => {
          const filled = i < filledCount
          return (
            <span
              key={i}
              className={`w-2 h-1.5 rounded-sm ${
                filled
                  ? selected ? 'bg-primary' : 'bg-light/40'
                  : 'bg-white/10'
              }`}
            />
          )
        })}
      </div>

      <div className={`text-xs font-bold leading-tight ${selected ? 'text-primary-text' : 'text-light'}`}>
        {lic.shortLabel}
      </div>
      <div className="text-[11px] text-light/50 mt-0.5 leading-tight">
        {lic.description}
      </div>
    </button>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

export function LicenceBenefits({
  rows,
  analyticsGbPerDay,
  userCount,
  licensedSeats,
  onLicensedSeatsChange,
  totalUsers,
  licence,
  onLicenceChange,
  defenderEnabled,
  onDefenderEnabledChange,
  totalEnrolledServers,
  windowsServerGbPerDay,
  linuxServerGbPerDay,
  analyticsBilling,
  onAnalyticsBillingChange,
  p2ServerOverride,
  onP2ServerOverrideChange,
  valuationRateUsd,
}: Props) {
  const { pricing, fxRate, eurRate, displayCurrency } = usePricing()
  const [alwaysFreeExpanded, setAlwaysFreeExpanded] = useState(false)

  const benefits = computeLicenceBenefits(
    rows,
    analyticsGbPerDay,
    licence,
    userCount,
    defenderEnabled,
    totalEnrolledServers,
    pricing,
    valuationRateUsd ?? pricing.paygRateUsd,
  )

  const selectedLicence = LICENCES.find(l => l.id === licence)!
  const isEmpty = rows.length === 0

  // E5 grant eligible rows (for display)
  const e5EligibleRows = rows.filter(
    r => r.logTier === 'analytics' && E5_GRANT_ELIGIBLE_SOURCE_IDS.has(r.source.id) && !r.source.isFree,
  )

  // Coverage percentage for Defender for Servers
  const defenderCoveragePct =
    benefits.defenderServersEligibleGbPerDay > 0
      ? Math.min(
          100,
          Math.round(
            (benefits.defenderServersGrantGbPerDay / benefits.defenderServersEligibleGbPerDay) * 100,
          ),
        )
      : 0

  return (
    <div className="bg-surface rounded-xl border border-white/10 shadow-sm overflow-hidden">

      {/* Header */}
      <div className="px-6 py-4 border-b border-white/10">
        <h2 className="text-lg font-semibold text-light">Licence Benefits</h2>
        <p className="text-sm text-light/50 mt-0.5">
          These benefits reduce your Sentinel bill — all data is still ingested and available for detection.
        </p>
      </div>

      <div className="px-6 py-4 border-b border-white/10">
        {isocBillingAllowed(licence) ? (
          <fieldset>
            <legend className="text-[11px] font-semibold text-light/60 uppercase tracking-widest">
              Billing model
            </legend>
            <div className="mt-3 flex flex-col gap-2">
              {([
                ['compare', 'Compare classic and ISOC'],
                ['classic', 'Classic only'],
                ['defender-isoc', 'ISOC only'],
              ] as const).map(([mode, label]) => (
                <label key={mode} className="flex items-center gap-2 text-sm text-light cursor-pointer">
                  <input
                    type="radio"
                    name="billing-model"
                    className="accent-primary"
                    checked={analyticsBilling === mode}
                    onChange={() => onAnalyticsBillingChange(mode)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        ) : (
          <p className="text-sm text-light/80">
            Defender ISOC needs {ISOC_ELIGIBLE_LICENCES_LABEL}.
          </p>
        )}
      </div>

      {/* Licence selector */}
      <div className="px-6 py-4 bg-dark border-b border-white/10">
        <p
          className="text-[11px] font-semibold text-light/60 uppercase tracking-widest mb-3"
          id="licence-group-label"
        >
          Your Microsoft 365 licence
        </p>
        <div
          className="grid grid-cols-2 sm:grid-cols-4 gap-2"
          role="group"
          aria-labelledby="licence-group-label"
        >
          {LICENCES.map(lic => (
            <LicenceCard
              key={lic.id}
              lic={lic}
              selected={licence === lic.id}
              onClick={() => onLicenceChange(lic.id)}
            />
          ))}
        </div>
        {/* The grant is per LICENSED SEAT of a qualifying SKU. Assuming every
            user is licensed over-credits any estate with F-series staff,
            contractors, guests or service accounts — and over-crediting
            understates the bill. */}
        {E5_QUALIFYING_LICENCES.has(licence) && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label htmlFor="licensed-seats" className="text-xs text-light/80">
              Licensed seats
            </label>
            <input
              id="licensed-seats"
              type="number"
              min={0}
              max={totalUsers}
              step={10}
              value={licensedSeats === null ? '' : Math.min(licensedSeats, totalUsers)}
              placeholder={String(totalUsers)}
              onChange={e => {
                const v = e.target.value.trim()
                onLicensedSeatsChange(v === '' ? null : Math.min(totalUsers, Math.max(0, Number(v) || 0)))
              }}
              className="w-28 px-2 py-1 text-sm rounded-md bg-surface border border-white/15 text-light font-mono focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <span className="text-[11px] text-light/60">
              {licensedSeats === null
                ? `Assuming all ${totalUsers.toLocaleString()} users are licensed. Enter the real seat count if fewer are.`
                : `${Math.min(licensedSeats, totalUsers).toLocaleString()} of ${totalUsers.toLocaleString()} users. Guests and service accounts earn no grant — count seats of this licence only.`}
            </span>
          </div>
        )}
        {selectedLicence.includes.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-3" aria-label="Included products">
            {selectedLicence.includes.map(product => (
              <span
                key={product}
                className="text-[11px] px-2 py-0.5 bg-primary/15 text-light rounded-full font-medium"
              >
                {product}
              </span>
            ))}
          </div>
        )}
      </div>

      {SECURITY_COPILOT_LICENCES.has(licence) && (
        <div className="px-6 py-4 border-b border-white/10">
          <h3 className="text-sm font-semibold text-light">Security Copilot included with E5 and E7</h3>
          <p className="text-xs text-light/60 mt-1.5 leading-relaxed max-w-3xl">
            Microsoft 365 E5 and E7 include {SECURITY_COPILOT_SCUS_PER_THOUSAND_LICENCES.toLocaleString('en-GB')} security
            compute units a month for every 1,000 paid user licences, up to {SECURITY_COPILOT_MONTHLY_CAP_SCUS.toLocaleString('en-GB')} a month.
            At {userCount.toLocaleString('en-GB')} licensed seats that is{' '}
            {formatScus(includedSecurityCopilotScus(userCount))} SCUs/month.
            That capacity can be used for Security Copilot in Microsoft Sentinel. The ingestion estimate is unchanged by this inclusion.
          </p>
        </div>
      )}

      {/* Always-Free Sources (collapsible) */}
      <div className="border-b border-white/10">
        <button
          type="button"
          onClick={() => setAlwaysFreeExpanded(v => !v)}
          aria-expanded={alwaysFreeExpanded}
          className="w-full px-6 py-3 flex items-center justify-between text-left hover:bg-white/5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
        >
          <span className="text-xs font-semibold text-light/60 uppercase tracking-wide">
            Always-Free Sources
          </span>
          <span
            className={`text-light/60 transition-transform duration-200 ${alwaysFreeExpanded ? 'rotate-180' : ''}`}
            aria-hidden="true"
          >
            ▾
          </span>
        </button>
        {alwaysFreeExpanded && (
          <div className="px-6 pb-4 space-y-2">
            <p className="text-xs text-light/60 mb-3">
              These sources are never billed for Analytics ingestion, regardless of licence.
            </p>
            {ALWAYS_FREE_SOURCES.map(src => (
              <div key={src.id} className="flex items-start gap-2">
                <span className="mt-0.5 text-primary-text text-xs">✓</span>
                <div>
                  <span className="text-xs font-medium text-light">{src.label}</span>
                  <span className="text-[11px] text-light/60 ml-1.5">{src.description}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {isEmpty ? (
        <div className="px-6 py-10 text-center">
          <p className="text-sm text-light/60">
            Select log sources in the Ingestion tab to see licence benefit calculations.
          </p>
        </div>
      ) : (
        <>
          {/* E5 Data Grant */}
          {benefits.e5IsActive && (
            <div className="px-6 py-4 border-b border-white/10">
              <div className="flex items-center gap-2 mb-3">
                <h3 className="text-sm font-semibold text-light">Microsoft 365 data grant</h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-primary/20 border border-primary/40 text-primary-text uppercase tracking-widest">
                  Active
                </span>
              </div>
              <p className="text-xs text-light/60 mb-4">
                {E5_DATA_GRANT_GB_PER_USER_PER_DAY * 1000} MB/user/day billing credit for Microsoft 365
                E5, E7, A5, F5, G5 and E5 Security, applied to Entra ID plus the Defender advanced
                hunting data from Endpoint, Identity, Office 365 and Cloud Apps — Analytics tier only.
                Microsoft counts licensed seats of the qualifying SKU, not total accounts.
              </p>

              <div className="flex flex-col lg:flex-row gap-4">
                {/* Eligible sources */}
                <div className="flex-1 space-y-2">
                  <h4 className="text-[11px] font-semibold text-light/50 uppercase tracking-wide">
                    Eligible sources
                  </h4>
                  {e5EligibleRows.length === 0 ? (
                    <p className="text-xs text-light/60 italic">
                      Select Entra ID or MDCA in the Ingestion tab to see the grant.
                    </p>
                  ) : (
                    <>
                      {e5EligibleRows.map(r => (
                        <div
                          key={r.source.id}
                          className="flex items-center justify-between py-1.5 border-b border-white/10 last:border-0"
                        >
                          <span className="text-xs text-light">{r.source.label}</span>
                          <span className="text-xs font-mono text-light/60">
                            {r.gbPerDay.toFixed(2)} GB/day
                          </span>
                        </div>
                      ))}
                      <div className="rounded-lg bg-dark border border-white/10 px-4 py-3 space-y-1.5 text-xs font-mono mt-2">
                        <div className="flex justify-between">
                          <span className="text-light/50">Eligible GB/day</span>
                          <span className="text-light/70">{benefits.e5EligibleAnalyticsGbPerDay.toFixed(2)} GB/day</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-light/50">Allowance ({userCount.toLocaleString()} users × {E5_DATA_GRANT_GB_PER_USER_PER_DAY * 1000} MB)</span>
                          <span className="text-light/70">{benefits.e5AllowanceGbPerDay.toFixed(2)} GB/day</span>
                        </div>
                        <div className="flex justify-between border-t border-white/10 pt-1.5">
                          <span className="text-light/50">Grant (capped)</span>
                          <span className="text-primary-text font-semibold">{benefits.e5GrantGbPerDay.toFixed(2)} GB/day</span>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Saving summary */}
                <div className="lg:w-48">
                  <div className={`rounded-lg px-3 py-3 border ${benefits.e5SavedMonthlyUsd > 0 ? 'bg-accent/10 border-accent/40' : 'bg-dark border-white/10'}`}>
                    <p className="text-[10px] font-semibold text-light/60 uppercase tracking-widest">
                      Monthly saving
                    </p>
                    <p className={`text-2xl font-bold font-mono mt-1 leading-none ${benefits.e5SavedMonthlyUsd > 0 ? 'text-light' : 'text-light/60'}`}>
                      {benefits.e5SavedMonthlyUsd > 0 ? fmtCurrency(benefits.e5SavedMonthlyUsd, displayCurrency, fxRate, eurRate, 0) : '—'}
                    </p>
                    {benefits.e5SavedMonthlyUsd > 0 && (
                      <p className="text-[10px] text-light/50 mt-1">
                        ${benefits.e5SavedMonthlyUsd.toLocaleString('en-GB', { maximumFractionDigits: 0 })} USD / month
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {!benefits.e5IsActive && (
            <div className="px-6 py-4 border-b border-white/10">
              <div className="flex items-center gap-2 mb-1">
                <h3 className="text-sm font-semibold text-light/50">Microsoft 365 data grant</h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white/5 border border-white/10 text-light/60 uppercase tracking-widest">
                  Not applicable
                </span>
              </div>
              <p className="text-xs text-light/60">
                Select Microsoft 365 E5, E7, A5, F5, G5 or E5 Security above to activate the 5 MB/user/day billing credit.
              </p>
            </div>
          )}

          {/* Defender for Servers P2 */}
          <div className="border-b border-white/10">
            <div className="px-6 py-4 flex items-start justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-light">Defender for Servers Plan 2</h3>
                <p className="text-sm text-light/50 mt-0.5">
                  Each enrolled server includes {DEFENDER_SERVERS_FREE_GB_PER_SERVER_PER_DAY * 1000} MB/day billing credit for
                  Windows Security Events (Linux Syslog is not eligible).
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <label htmlFor="p2-servers" className="text-xs text-light/80">P2 servers</label>
                  <input
                    id="p2-servers"
                    type="number"
                    min={0}
                    value={p2ServerOverride ?? ''}
                    placeholder={String(totalEnrolledServers)}
                    onChange={e => {
                      const v = e.target.value.trim()
                      if (v === '') {
                        onP2ServerOverrideChange(null)
                        return
                      }
                      const n = Math.max(0, Math.trunc(Number(v) || 0))
                      onP2ServerOverrideChange(n)
                      if (n > 0 && !defenderEnabled) onDefenderEnabledChange(true)
                    }}
                    className="w-28 px-2 py-1 text-sm rounded-md bg-surface border border-white/15 text-light font-mono focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                  <span className="text-[11px] text-light/60">
                    Leave blank to use the server counts on the Ingestion tab.
                  </span>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={defenderEnabled}
                onClick={() => onDefenderEnabledChange(!defenderEnabled)}
                aria-label="Toggle Defender for Servers Plan 2"
                className={[
                  'relative inline-flex h-6 w-11 flex-shrink-0 rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
                  defenderEnabled ? 'bg-primary' : 'bg-surface-inset',
                ].join(' ')}
              >
                <span
                  className={[
                    'pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow ring-0 transition-transform',
                    defenderEnabled ? 'translate-x-5' : 'translate-x-0',
                  ].join(' ')}
                />
              </button>
            </div>

            {defenderEnabled && (
              <div className="px-6 pb-4">
                <div className="flex flex-col lg:flex-row gap-4">
                  {/* Coverage info */}
                  <div className="flex-1 space-y-4">
                    <div>
                      <p className="text-xs text-light/70 mb-1">
                        {totalEnrolledServers} servers enrolled × {DEFENDER_SERVERS_FREE_GB_PER_SERVER_PER_DAY * 1000} MB/day
                        = {benefits.defenderServersAllowanceGbPerDay.toFixed(2)} GB/day allowance
                      </p>
                      <p className="text-[11px] text-light/60">
                        Server counts are configured in the Ingestion tab → Server Workloads section.
                      </p>
                    </div>

                    {/* Server source breakdown */}
                    <div className="space-y-2">
                      <h4 className="text-[11px] font-semibold text-light/50 uppercase tracking-wide">
                        Server log sources
                      </h4>
                      {windowsServerGbPerDay > 0 && (
                        <div className="flex items-center justify-between py-1.5 border-b border-white/10">
                          <span className="text-xs text-light">Windows Security Events</span>
                          <span className="text-xs font-mono text-primary-text">{windowsServerGbPerDay.toFixed(2)} GB/day (eligible)</span>
                        </div>
                      )}
                      {linuxServerGbPerDay > 0 && (
                        <div className="flex items-center justify-between py-1.5 border-b border-white/10">
                          <span className="text-xs text-light/60">Linux Syslog</span>
                          <span className="text-xs font-mono text-light/60">{linuxServerGbPerDay.toFixed(2)} GB/day (not eligible)</span>
                        </div>
                      )}
                      {benefits.defenderServersEligibleGbPerDay === 0 && (
                        <p className="text-xs text-light/60 italic">
                          Add Windows server workloads in the Ingestion tab to see savings.
                        </p>
                      )}
                      {benefits.defenderServersEligibleGbPerDay > 0 && (
                        <div className="pt-1">
                          <div className="flex items-center justify-between text-xs text-light/50 mb-1.5">
                            <span>Free allowance coverage</span>
                            <span className="font-semibold text-primary-text">{defenderCoveragePct}%</span>
                          </div>
                          <div className="h-2.5 rounded-full bg-surface-inset overflow-hidden" aria-hidden="true">
                            <div
                              className="h-full bg-primary rounded-full transition-all duration-500"
                              style={{ width: `${defenderCoveragePct}%` }}
                            />
                          </div>
                          <div className="flex justify-between text-[10px] text-light/60 mt-1">
                            <span>{benefits.defenderServersGrantGbPerDay.toFixed(2)} GB/day covered</span>
                            <span>
                              {Math.max(0, benefits.defenderServersEligibleGbPerDay - benefits.defenderServersGrantGbPerDay).toFixed(2)} GB/day billed
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Saving summary */}
                  <div className="lg:w-48">
                    <div className={`rounded-lg px-3 py-3 border ${benefits.defenderServersSavedMonthlyUsd > 0 ? 'bg-accent/10 border-accent/40' : 'bg-dark border-white/10'}`}>
                      <p className="text-[10px] font-semibold text-light/60 uppercase tracking-widest">
                        Monthly saving
                      </p>
                      <p className={`text-2xl font-bold font-mono mt-1 leading-none ${benefits.defenderServersSavedMonthlyUsd > 0 ? 'text-light' : 'text-light/60'}`}>
                        {benefits.defenderServersSavedMonthlyUsd > 0
                          ? fmtCurrency(benefits.defenderServersSavedMonthlyUsd, displayCurrency, fxRate, eurRate, 0)
                          : '—'}
                      </p>
                      {benefits.defenderServersSavedMonthlyUsd > 0 && (
                        <p className="text-[10px] text-light/50 mt-1">
                          ${benefits.defenderServersSavedMonthlyUsd.toLocaleString('en-GB', { maximumFractionDigits: 0 })} USD / month
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Benefits summary */}
          <div className="px-6 py-4 bg-dark">
            <h3 className="text-xs font-semibold text-light/50 uppercase tracking-wide mb-3">
              Benefits summary
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-lg px-3 py-2.5 bg-surface border border-white/10 space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-light/50">Total analytics</span>
                  <span className="font-mono text-light/70">{analyticsGbPerDay.toFixed(2)} GB/day</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-light/50">Total credits</span>
                  <span className="font-mono text-primary-text font-semibold">−{benefits.totalGrantGbPerDay.toFixed(2)} GB/day</span>
                </div>
                <div className="flex justify-between border-t border-white/10 pt-1">
                  <span className="text-light/50">Billable analytics</span>
                  <span className="font-mono text-light font-semibold">{benefits.billableAnalyticsGbPerDay.toFixed(2)} GB/day</span>
                </div>
              </div>

              <div className={`rounded-lg px-3 py-2.5 border ${benefits.totalSavedMonthlyUsd > 0 ? 'bg-accent/10 border-accent/30' : 'bg-surface border-white/10'}`}>
                <p className="text-[10px] font-semibold text-light/50 uppercase tracking-widest">
                  Total monthly saving
                </p>
                <p className={`text-2xl font-bold font-mono mt-1 leading-none ${benefits.totalSavedMonthlyUsd > 0 ? 'text-light' : 'text-light/60'}`}>
                  {benefits.totalSavedMonthlyUsd > 0 ? fmtCurrency(benefits.totalSavedMonthlyUsd, displayCurrency, fxRate, eurRate, 0) : '—'}
                </p>
              </div>

              <div className="rounded-lg px-3 py-2.5 bg-surface border border-white/10 text-xs space-y-1">
                <p className="text-[10px] font-semibold text-light/60 uppercase tracking-widest mb-2">
                  Commitment tiers use
                </p>
                <p className="text-sm font-mono font-bold text-primary-text">
                  {benefits.billableAnalyticsGbPerDay.toFixed(2)} GB/day
                </p>
                <p className="text-[11px] text-light/60 leading-snug">
                  Post-benefit billable Analytics GB — the basis for tier selection below.
                </p>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Footer */}
      <div className="px-6 py-3 border-t border-white/10 text-[11px] text-light/60 leading-relaxed">
        All data is still ingested into Sentinel for full detection and investigation coverage.
        Billing credits reduce the Analytics GB charged — they do not affect total ingestion volume.
        E5 data grant covers Entra ID and the Defender advanced hunting sources on the Analytics tier.
        It is granted per licensed seat of a qualifying SKU, not per account.
        Defender for Servers P2 credit applies to Windows Security Events only — Linux Syslog is not eligible.
        The credit is not free: Plan 2 is a paid Defender for Cloud plan charged per server per month,
        so weigh the credit shown here against that licence cost before treating it as a saving. It must
        also be enabled on the <em>workspace</em>, not only on the subscription.
      </div>
    </div>
  )
}
