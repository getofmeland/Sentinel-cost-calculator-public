import { useState } from 'react'
import type { AnalyticsBillingMode, RetentionSetting } from '../data/pricing'
import { getTierDefinition } from '../data/logTiers'
import { SourceEstimateRow } from '../utils/ingestion'
import { fmtCurrency } from '../utils/currency'
import {
  analyticsRetentionOptions,
  fmtRetentionOption,
  optionsIncluding,
  totalRetentionOptions,
  withAnalyticsDays,
  withTotalDays,
} from '../utils/retention'
import { usePricing } from '../contexts/PricingContext'
import { ISOC_INCLUDED_ANALYTICS_SOURCE_IDS } from '../data/pricing'

interface RetentionStrategyPanelProps {
  analyticsRows: SourceEstimateRow[]
  onRetentionChange: (id: string, setting: RetentionSetting) => void
  hasCustomPerSource: boolean
  analyticsBilling: AnalyticsBillingMode
}

export function RetentionStrategyPanel({
  analyticsRows,
  onRetentionChange,
  hasCustomPerSource,
  analyticsBilling,
}: RetentionStrategyPanelProps) {
  const { pricing, fxRate, displayCurrency, eurRate, analyticsRetentionRateNote } = usePricing()
  const [perSourceOpen, setPerSourceOpen] = useState(false)

  const queryRateLabel = fmtCurrency(pricing.dataLakeQueryRateUsd, displayCurrency, fxRate, eurRate, 3)
  const analyticsFreeRetentionDays = getTierDefinition('analytics').freeRetentionDays
  const showIsocDefender = analyticsBilling === 'defender-isoc'
    && analyticsRows.some(r => ISOC_INCLUDED_ANALYTICS_SOURCE_IDS.has(r.source.id))

  return (
    <div className="space-y-3">
      {analyticsRetentionRateNote && (
        <p className="text-xs text-light/60">
          Extended Analytics retention: {analyticsRetentionRateNote}
        </p>
      )}
      <p className="text-xs text-light/60">
        Analytics retention is the interactive period, with full KQL. Days beyond {analyticsFreeRetentionDays} are
        charged at the Analytics retention rate. Total retention can run on into the data lake: from the end of
        the Analytics period only compressed storage is charged, at about a sixth of the raw volume. Searching
        that lake tail costs {queryRateLabel}/GB scanned.
      </p>
      {showIsocDefender && (
        <p className="text-xs text-light/60">
          Included Defender data under ISOC can stay interactive for 90, 180, 365 or 730 days. 90 days is free.
          Anything from 90 to 180 days is billed as 180.
        </p>
      )}

      {analyticsRows.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setPerSourceOpen(o => !o)}
            className="text-xs text-light/60 hover:text-light transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 rounded"
          >
            {perSourceOpen
              ? hasCustomPerSource
                ? '▴ Per-source: Custom configuration active'
                : '▴ Per-source configuration'
              : 'Configure per source ▾'}
          </button>

          {perSourceOpen && (
            <div className="mt-2 rounded-lg border border-white/10 overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-dark text-[10px] uppercase tracking-wide text-light/60">
                    <th className="px-3 py-2 text-left font-medium">Source</th>
                    <th className="px-3 py-2 text-right font-medium">GB/day</th>
                    <th className="px-3 py-2 text-center font-medium">Analytics retention</th>
                    <th className="px-3 py-2 text-center font-medium">Total retention</th>
                    <th className="px-3 py-2 text-right font-medium">Monthly cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {analyticsRows.map(r => {
                    const setting = r.retention
                    const analyticsOptions = optionsIncluding(
                      analyticsRetentionOptions(r.source.id, analyticsBilling),
                      setting.analyticsDays,
                    )
                    const totalOptions = optionsIncluding(
                      totalRetentionOptions(setting.analyticsDays, 'analytics'),
                      setting.totalDays,
                    )
                    return (
                      <tr key={r.source.id}>
                        <td className="px-3 py-2 text-light/70 font-medium">{r.source.label}</td>
                        <td className="px-3 py-2 text-right font-mono text-light/60">{r.gbPerDay.toFixed(2)}</td>
                        <td className="px-3 py-2 text-center">
                          <select
                            aria-label={`Analytics retention for ${r.source.label}`}
                            value={setting.analyticsDays}
                            onChange={e => onRetentionChange(
                              r.source.id,
                              withAnalyticsDays(setting, Number(e.target.value)),
                            )}
                            className="text-[10px] border border-white/15 rounded px-1 py-0.5 bg-surface text-light/70 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                          >
                            {analyticsOptions.map(days => (
                              <option key={days} value={days}>
                                {fmtRetentionOption(days, analyticsFreeRetentionDays)}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2 text-center">
                          <select
                            aria-label={`Total retention for ${r.source.label}`}
                            value={setting.totalDays}
                            onChange={e => onRetentionChange(
                              r.source.id,
                              withTotalDays(setting, Number(e.target.value), 'analytics', r.source.id, analyticsBilling),
                            )}
                            className="text-[10px] border border-white/15 rounded px-1 py-0.5 bg-surface text-light/70 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                          >
                            {totalOptions.map(days => (
                              <option key={days} value={days}>
                                {fmtRetentionOption(days, analyticsFreeRetentionDays)}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-light/60">
                          {r.retentionMonthlyCostUsd > 0 ? fmtCurrency(r.retentionMonthlyCostUsd, displayCurrency, fxRate, eurRate, 2) : '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
