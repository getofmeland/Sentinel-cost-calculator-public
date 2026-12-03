import { ISOC_DATA_EXPORT_USD_PER_GB, ISOC_DATA_RESTORE_USD_PER_GB_DAY } from '../data/pricing'
import type { LakeUsageInput } from '../utils/lakeUsage'
import { lakeUsageMonthlyUsd } from '../utils/lakeUsage'
import { fmtCurrency } from '../utils/currency'
import { usePricing } from '../contexts/PricingContext'

interface Props {
  value: LakeUsageInput
  onChange: (next: LakeUsageInput) => void
  isocBilling: boolean
}

const FIELDS: Array<{ key: keyof LakeUsageInput; label: string; hint: string }> = [
  { key: 'lakeQueryGbPerMonth', label: 'Lake query', hint: 'GB scanned / month' },
  { key: 'kqlJobScanGbPerMonth', label: 'KQL job scans', hint: 'GB scanned / month' },
  { key: 'kqlJobOutputGbPerMonth', label: 'KQL job output', hint: 'GB ingested / month' },
  { key: 'summaryRuleScanGbPerMonth', label: 'Summary rule scans', hint: 'GB scanned / month' },
  { key: 'summaryRuleOutputGbPerMonth', label: 'Summary rule output', hint: 'GB ingested / month' },
  { key: 'isocExportGbPerMonth', label: 'ISOC data export', hint: 'GB / month' },
  { key: 'isocRestoreGbDays', label: 'ISOC restore', hint: 'GB-days' },
]

export function LakeUsagePanel({ value, onChange, isocBilling }: Props) {
  const { pricing, displayCurrency, fxRate, eurRate } = usePricing()
  const cost = lakeUsageMonthlyUsd(value, pricing, isocBilling)
  const queryRate = isocBilling ? pricing.isoc.dataLakeQueryUsdPerGb : pricing.dataLakeQueryRateUsd

  return (
    <div className="bg-surface rounded-xl border border-white/10 px-6 py-4 space-y-3">
      <div>
        <p className="text-sm font-semibold text-light">Lake queries, jobs and ISOC export</p>
        <p className="text-xs text-light/60 mt-0.5 max-w-2xl">
          Optional. Scans are charged per GB at {fmtCurrency(queryRate, displayCurrency, fxRate, eurRate, 4)}/GB
          {isocBilling ? ' on the ISOC data lake query meter' : ''}.
          Job and summary-rule output is ingestion. Export is {fmtCurrency(ISOC_DATA_EXPORT_USD_PER_GB, displayCurrency, fxRate, eurRate, 2)}/GB and restore is {fmtCurrency(ISOC_DATA_RESTORE_USD_PER_GB_DAY, displayCurrency, fxRate, eurRate, 2)} per GB-day, on the ISOC meters.
          Leave a field blank to keep it out of the total.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {FIELDS.map(field => (
          <label key={field.key} className="block">
            <span className="block text-xs font-medium text-light/80">{field.label}</span>
            <span className="block text-[11px] text-light/60 mb-1">{field.hint}</span>
            <input
              type="number"
              min={0}
              value={value[field.key] || ''}
              onChange={e => {
                const n = Math.max(0, Number(e.target.value) || 0)
                onChange({ ...value, [field.key]: n })
              }}
              className="w-full sm:w-40 px-2 py-1.5 text-sm rounded-md bg-surface-raised border border-white/15 text-light font-mono focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </label>
        ))}
      </div>
      {cost.totalUsd > 0 && (
        <p className="text-xs text-light/80">
          These add {fmtCurrency(cost.totalUsd, displayCurrency, fxRate, eurRate, 2)} a month.
        </p>
      )}
    </div>
  )
}
