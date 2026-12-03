/**
 * Tables Microsoft currently includes with Defender ISOC, separate from the
 * classic E5 grant list in grantEligibleTables.ts. The two lists are not the
 * same offer and must not be merged.
 *
 * Transcribed from the "90-day retention" list on
 * https://learn.microsoft.com/en-us/defender-xdr/integrated-security-operations-data-billing-retention
 * as read on 3 December 2026. The endpoint set is eight tables. It is
 * DeviceRegistryEvents and DisruptionAndResponseEvents, not DeviceInfo or
 * DeviceNetworkInfo. AgentsInfo and IdentityAccountInfo are retention
 * exceptions (30 days in XDR) and are not in this set, so a paste of either
 * stays on the paid ISOC meter.
 *
 * Matching is case-insensitive. A table not on this list is additional data.
 */
export const ISOC_INCLUDED_TABLES: ReadonlySet<string> = new Set([
  // Alerts
  'alertevidence',
  'alertinfo',
  // Behaviors
  'behaviorentities',
  'behaviorinfo',
  // Microsoft Defender for Cloud
  'cloudpolicyenforcementevents',
  'cloudkeyvaultevents',
  'cloudprocessevents',
  'cloudstorageaggregatedevents',
  'cloudauditevents',
  'clouddnsevents',
  // Microsoft Defender for Cloud Apps
  'cloudappevents',
  'oauthappinfo',
  // Microsoft Defender for Endpoint
  'deviceevents',
  'devicefileevents',
  'deviceimageloadevents',
  'devicelogonevents',
  'devicenetworkevents',
  'deviceprocessevents',
  'deviceregistryevents',
  'disruptionandresponseevents',
  // Microsoft Defender for Identity
  'identitydirectoryevents',
  'identityevents',
  'identitylogonevents',
  'identityqueryevents',
  // Microsoft Defender for Office 365, including the email and message tables
  'callactivityevents',
  'campaigninfo',
  'emailattachmentinfo',
  'emailevents',
  'emailpostdeliveryevents',
  'emailurlinfo',
  'filemaliciouscontentinfo',
  'messageevents',
  'messagepostdeliveryevents',
  'messageurlinfo',
  'urlclickevents',
  // Microsoft Entra
  'entraidsigninevents',
  'entraidspnsigninevents',
  'graphapiauditevents',
])

export function isIsocIncludedTable(tableName: string): boolean {
  return ISOC_INCLUDED_TABLES.has(tableName.trim().toLowerCase())
}
