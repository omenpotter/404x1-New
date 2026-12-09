// Constants shared by the reward executor and the settlement console. Kept apart so that code which only needs a number never
// has to import the executor itself (a test pins the reward hook as the executor's single importer).

/**
 * Review threshold for a player's unpaid once-ever entitlements. This is NOT a cap and must never refuse an entitlement:
 * a legitimate player can clear all 700 campaign levels and unlock all 21 achievements, and queue capacity is not a
 * reason to destroy eligibility. It only flags the account for administrative review.
 */
export const DEFERRED_REVIEW_THRESHOLD = 20;
