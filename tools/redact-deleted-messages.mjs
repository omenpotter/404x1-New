#!/usr/bin/env node
// One-off clean-up for chat messages deleted before deletion blanked their content (security audit 2026-12-19).
//
// Message rows are publicly readable, and a deletion used to set only `is_deleted`, so the text and image link of every
// earlier deleted message are still readable. This finds deleted rows that still hold content, and replies that still
// quote a deleted message, and blanks those fields with the same values the backend now writes on deletion
// (base44/shared/messageRedaction.ts; a test keeps the two lists equal).
//
// DRY RUN by default: nothing is written unless --apply is given. Prints counts only, never message text or ids.
//   BASE44_APP_ID=... BASE44_TOKEN=<owner/admin access token> node tools/redact-deleted-messages.mjs           # dry run
//   BASE44_APP_ID=... BASE44_TOKEN=<owner/admin access token> node tools/redact-deleted-messages.mjs --apply   # writes
import { pathToFileURL } from 'node:url';

/** Must equal DELETED_MESSAGE_FIELDS in base44/shared/messageRedaction.ts. */
export const DELETED_MESSAGE_FIELDS = Object.freeze({ message: '', image_url: null, has_image: false, reply_to_message: null });

const PAGE = 500;
const QUOTE_CHUNK = 50;

const hasContent = (m) => (typeof m.message === 'string' && m.message !== '') || !!m.image_url || m.has_image === true
  || (typeof m.reply_to_message === 'string' && m.reply_to_message !== '');

async function allRows(entities, query) {
  const out = [];
  for (let skip = 0; ; skip += PAGE) {
    const page = (await entities.Message.filter(query, 'created_date', PAGE, skip)) || [];
    out.push(...page);
    if (page.length < PAGE) break;
  }
  return out;
}

/**
 * Find (and with apply: true, blank) leftover content. Returns counts only.
 * `entities` is a Base44 entities client (createClient(...).entities) or any object with the same Message methods.
 */
export async function redactDeletedMessages(entities, { apply = false } = {}) {
  const deleted = await allRows(entities, { is_deleted: true });
  const leaking = deleted.filter(hasContent);
  const deletedIds = deleted.map((m) => m.id).filter(Boolean);

  const quoting = [];
  for (let i = 0; i < deletedIds.length; i += QUOTE_CHUNK) {
    const ids = deletedIds.slice(i, i + QUOTE_CHUNK);
    const rows = (await entities.Message.filter({ reply_to_message_id: { $in: ids } }, null, 1000)) || [];
    for (const r of rows) if (!r.is_deleted && typeof r.reply_to_message === 'string' && r.reply_to_message !== '') quoting.push(r);
  }

  const result = { apply, deleted_rows: deleted.length, deleted_rows_with_content: leaking.length, quotes_of_deleted: quoting.length, redacted: 0, quotes_redacted: 0, failed: 0 };
  if (!apply) return result;

  for (const m of leaking) {
    try { await entities.Message.update(m.id, { ...DELETED_MESSAGE_FIELDS }); result.redacted++; } catch { result.failed++; }
  }
  for (const r of quoting) {
    try { await entities.Message.update(r.id, { reply_to_message: null }); result.quotes_redacted++; } catch { result.failed++; }
  }
  return result;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const { BASE44_APP_ID: appId, BASE44_TOKEN: token } = process.env;
  if (!appId || !token) {
    console.error('Set BASE44_APP_ID and BASE44_TOKEN (an admin access token). The token is never printed or stored.');
    process.exit(2);
  }
  const { createClient } = await import('@base44/sdk');
  const client = createClient({ appId, token, requiresAuth: false });
  try {
    const r = await redactDeletedMessages(client.entities, { apply });
    console.log(apply ? 'Mode: APPLY (rows are being written)' : 'Mode: dry run (nothing written; pass --apply to write)');
    console.log(`Deleted messages:                 ${r.deleted_rows}`);
    console.log(`  still holding text or an image: ${r.deleted_rows_with_content}`);
    console.log(`Replies quoting a deleted message: ${r.quotes_of_deleted}`);
    if (apply) console.log(`Redacted: ${r.redacted} deleted, ${r.quotes_redacted} quotes; failed: ${r.failed}`);
    if (r.failed) process.exit(1);
  } catch (e) {
    // The error text could carry a request URL; print only its class so no credential or content reaches the terminal log.
    console.error(`Failed: ${e?.name || 'Error'}${e?.status ? ` (HTTP ${e.status})` : ''}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
