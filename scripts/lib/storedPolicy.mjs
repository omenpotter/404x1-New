// Fail-closed validation of the stored ArenaRewardPolicy row ('game_rewards') against the owner-approved configuration.
// The row stores JSON-encoded string fields (amounts_json, difficulty_multipliers_json, stacking_json, history_json); a
// missing, unparsable or unexpected value is a FAILURE. Schema defaults are never assumed to equal stored values.
import * as P from '../../base44/shared/arena/rewardPolicy.ts';
import { STACKING_POLICY } from '../../base44/shared/rewards/rewardStack.ts';
import { DEFERRED_REVIEW_THRESHOLD } from '../../base44/shared/rewards/rewardConstants.ts';

const parse = (s, fallback, label, out) => {
  if (s === undefined || s === null || s === '') return fallback;
  if (typeof s !== 'string') { out.push(`${label} is not a JSON string`); return undefined; }
  try { return JSON.parse(s); } catch { out.push(`${label} is not valid JSON`); return undefined; }
};
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** @returns {{ok:boolean, problems:string[], notes:string[]}} */
export function validateStoredPolicy(row, { expectEnabled } = {}) {
  const problems = [], notes = [];
  if (!row || typeof row !== 'object' || Array.isArray(row)) return { ok: false, problems: ['stored policy row missing or not an object'], notes };
  if (row.key !== 'game_rewards') problems.push('row key must be "game_rewards"');
  // ---- amounts: all 74, no missing, no unexpected, exact values
  const wrapped = parse(row.amounts_json, undefined, 'amounts_json', problems);
  if (wrapped === undefined && !problems.some((x) => x.startsWith('amounts_json'))) problems.push('amounts_json is empty (no amounts configured)');
  const amounts = wrapped && typeof wrapped === 'object' ? (wrapped.amounts && typeof wrapped.amounts === 'object' ? wrapped.amounts : wrapped) : null;
  if (amounts) {
    const approved = P.OWNER_APPROVED_AMOUNTS;
    const missing = Object.keys(approved).filter((k) => !(k in amounts));
    const extra = Object.keys(amounts).filter((k) => !(k in approved));
    const wrong = Object.keys(approved).filter((k) => k in amounts && amounts[k] !== approved[k]);
    if (Object.keys(approved).length !== 74) problems.push('approved table does not hold 74 keys (code defect)');
    if (missing.length) problems.push(`missing reward keys: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ` (+${missing.length - 5})` : ''}`);
    if (extra.length) problems.push(`unexpected reward keys: ${extra.slice(0, 5).join(', ')}`);
    if (wrong.length) problems.push(`amount differs from the approved table for ${wrong.length} key(s): ${wrong.slice(0, 5).map((k) => `${k}=${amounts[k]}`).join(', ')}`);
  } else if (wrapped !== undefined) problems.push('amounts_json does not contain an amounts object');
  // ---- caps, cooldown
  if (row.daily_cap !== P.APPROVED_DAILY_CAP) problems.push(`daily_cap must be ${P.APPROVED_DAILY_CAP}, stored ${JSON.stringify(row.daily_cap)}`);
  if (row.weekly_cap !== P.APPROVED_WEEKLY_CAP) problems.push(`weekly_cap must be ${P.APPROVED_WEEKLY_CAP}, stored ${JSON.stringify(row.weekly_cap)}`);
  if (row.cooldown_minutes !== P.APPROVED_COOLDOWN_MINUTES) problems.push(`cooldown_minutes must be ${P.APPROVED_COOLDOWN_MINUTES} (schema default is 0), stored ${JSON.stringify(row.cooldown_minutes)}`);
  // ---- minimum durations: the stored value is one number; the code floors it per game, so the EFFECTIVE value per game is compared
  const mr = row.min_run_ms;
  if (!Number.isFinite(mr) || mr < 0) problems.push(`min_run_ms invalid: ${JSON.stringify(mr)}`);
  else {
    const eff = Object.fromEntries(['snake', 'merge', 'duel', 'nocross'].map((g) => [g, P.minRunMsFor({ min_run_ms: mr }, g)]));
    if (!eq(eff, P.APPROVED_MIN_RUN_MS)) problems.push(`effective minimum durations ${JSON.stringify(eff)} differ from approved ${JSON.stringify(P.APPROVED_MIN_RUN_MS)} (stored min_run_ms ${mr} must be <= 15000)`);
    else notes.push(`effective minimum durations verified for snake 15 s, merge 20 s, signature 20 s, no cross 30 s (stored ${mr}, floored per game by code)`);
  }
  // ---- multipliers: empty means 1; anything stored must be exactly 1
  const mult = parse(row.difficulty_multipliers_json, {}, 'difficulty_multipliers_json', problems);
  if (mult !== undefined) {
    if (!mult || typeof mult !== 'object' || Array.isArray(mult)) problems.push('difficulty_multipliers_json must be an object');
    else { const bad = Object.entries(mult).filter(([, v]) => v !== 1); if (bad.length) problems.push(`multipliers must all be 1: ${bad.map(([k, v]) => `${k}=${v}`).join(', ')}`); }
  }
  // ---- stacking and deferral: empty means the code constant applies; anything stored must match it exactly
  const stack = parse(row.stacking_json, {}, 'stacking_json', problems);
  if (stack !== undefined) {
    if (!stack || typeof stack !== 'object' || Array.isArray(stack)) problems.push('stacking_json must be an object');
    else if (Object.keys(stack).length === 0) notes.push('stacking_json empty: the approved order and deferral policy are enforced by code (STACKING_POLICY)');
    else {
      const want = { order: STACKING_POLICY.order, deferred_on_cap: true, max_deferred_per_player: DEFERRED_REVIEW_THRESHOLD, approved: true };
      for (const [k, v] of Object.entries(want)) if (!eq(stack[k], v)) problems.push(`stacking_json.${k} must be ${JSON.stringify(v)}, stored ${JSON.stringify(stack[k])}`);
      for (const k of Object.keys(stack)) if (!(k in want) && k !== 'note') problems.push(`stacking_json has unexpected field ${k}`);
      for (const k of ['expiry', 'forfeiture', 'auto_settle', 'automatic_settlement']) if (stack[k]) problems.push(`stacking_json.${k} must not be set (no expiry, no forfeiture, no automatic settlement)`);
    }
  }
  if (!eq(STACKING_POLICY.order, ['achievement', 'campaign', 'daily', 'duel_win', 'record', 'run'])) problems.push('code stacking order differs from the approved priority (code defect)');
  // ---- state
  if (typeof row.enabled !== 'boolean') problems.push('enabled must be a boolean');
  if (typeof row.paused !== 'boolean') problems.push('paused must be a boolean');
  if (!Number.isInteger(row.policy_version) || row.policy_version < P.APPROVED_POLICY_VERSION) problems.push(`policy_version invalid: ${JSON.stringify(row.policy_version)}`);
  if (expectEnabled === true && !(row.enabled === true && row.paused === false)) problems.push('expected enabled=true and paused=false');
  if (expectEnabled === false && row.enabled !== false) problems.push('expected enabled=false (activation has not been performed yet)');
  if (row.persisted === false) problems.push('row is the in-code default (persisted=false): no stored production row was supplied');
  return { ok: problems.length === 0, problems, notes };
}

/** Emergency pause is verified when no issuance can run: paused, or not enabled. */
export function pauseVerified(row) {
  return !!row && typeof row === 'object' && (row.paused === true || row.enabled === false);
}
