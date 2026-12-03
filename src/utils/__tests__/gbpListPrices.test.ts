// @vitest-environment node
/**
 * UK South GBP list prices, recorded from the Retail Prices API on 3 December 2026:
 *   currencyCode='GBP', armRegionName eq 'uksouth'
 * Sentinel pay-as-you-go was 4.1023 and Defender ISOC pay-as-you-go was 2.196.
 */
import { describe, it, expect } from 'vitest'
import fixture from '../../services/__tests__/sentinel-uksouth-gbp.fixture.json'
import { parseDefenderIsoc, parsePayg, type AzurePriceItem } from '../../services/azurePricing'
import { DEFENDER_ISOC_RATE_USD_PER_GB, EXCHANGE_RATE_USD_TO_GBP, PAYG_RATE_USD_PER_GB } from '../../data/pricing'
import { fmtRate } from '../currency'

const items = fixture.Items as AzurePriceItem[]

describe('UK South GBP list prices', () => {
  it('reads Sentinel pay-as-you-go at £4.1023 and ISOC pay-as-you-go at £2.196', () => {
    expect(parsePayg(items)).toBe(4.1023)
    expect(parseDefenderIsoc(items)).toBe(2.196)
  })

  it('shows those figures from the USD rates and the Microsoft fallback ratio', () => {
    expect(fmtRate(PAYG_RATE_USD_PER_GB, 'GBP', EXCHANGE_RATE_USD_TO_GBP, 0.9115)).toBe('£4.1023')
    expect(fmtRate(DEFENDER_ISOC_RATE_USD_PER_GB, 'GBP', EXCHANGE_RATE_USD_TO_GBP, 0.9115)).toBe('£2.196')
  })
})
