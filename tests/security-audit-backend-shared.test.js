// Security audit 2026-12-19, backend: regression tests for the shared modules (no network, no platform, synthetic data).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeImageUrl } from '../base44/shared/images.ts';
import { allowedOrigin, isOwnPreviewHost } from '../base44/shared/cors.ts';
import { clientIp, clientKey, createLimiter } from '../base44/shared/rateLimit.ts';
import { MIN_ACCOUNT_AGE_DAYS, accountOldEnough, accountTooNewMessage } from '../base44/shared/accountAge.ts';
import { DELETED_MESSAGE_FIELDS, redactDeletedMessage } from '../base44/shared/messageRedaction.ts';
import { isActiveStaff } from '../base44/shared/staff.ts';
import { messageSecret } from '../base44/shared/signInMessage.ts';
import { DELETED_MESSAGE_FIELDS as SCRIPT_FIELDS, redactDeletedMessages } from '../tools/redact-deleted-messages.mjs';
import * as fake from './harness/fakeSdk.js';

const APP = '6988b1920d2dc3e06784fc73';
const ROOT = path.resolve(import.meta.dirname, '..');
const DAY = 24 * 60 * 60 * 1000;

// Some shared modules read Deno.env; give them a controllable one for the duration of a test.
let savedDeno;
const setEnv = (env) => { globalThis.Deno = { env: { get: (k) => env[k] } }; };
beforeEach(() => { savedDeno = globalThis.Deno; });
afterEach(() => { if (savedDeno === undefined) delete globalThis.Deno; else globalThis.Deno = savedDeno; });

describe('fix 4: chat images only from this app\'s exact storage hosts', () => {
  const accepted = [
    `https://qtrypzzcjebvfcihiynt.supabase.co/storage/v1/object/public/base44-prod/public/${APP}/a1.png`,
    `https://media.base44.app/api/apps/${APP}/files/photo.png`,
    `https://base44.app/api/apps/${APP}/files/public/${APP}/photo.png`,
    `https://404x1.base44.app/api/apps/${APP}/files/photo.webp`,
    `https://media.base44.com/images/public/${APP}/generated.png`,
  ];
  it('accepts each pinned host under its own path prefix', () => {
    for (const url of accepted) expect(normalizeImageUrl(url, APP), url).toBe(url);
  });
  it('refuses another Supabase project or another Base44 app host carrying this app id', () => {
    expect(normalizeImageUrl(`https://attacker-proj.supabase.co/storage/v1/object/public/base44-prod/public/${APP}/p.png`, APP)).toBeNull();
    expect(normalizeImageUrl(`https://attacker-proj.supabase.co/functions/v1/files/${APP}/x.png`, APP)).toBeNull();
    expect(normalizeImageUrl(`https://other-app.base44.app/api/apps/${APP}/files/x.png`, APP)).toBeNull();
    expect(normalizeImageUrl(`https://evil.media.base44.app/api/apps/${APP}/files/x.png`, APP)).toBeNull();
  });
  it('refuses the right host with the app id somewhere other than its own folder', () => {
    expect(normalizeImageUrl(`https://qtrypzzcjebvfcihiynt.supabase.co/storage/v1/object/public/other-bucket/public/${APP}/a.png`, APP)).toBeNull();
    expect(normalizeImageUrl(`https://media.base44.app/x/files/${APP}/a.png`, APP)).toBeNull();
    expect(normalizeImageUrl(`https://media.base44.com/images/public/deadbeef/${APP}/a.png`, APP)).toBeNull();
    expect(normalizeImageUrl(`https://media.base44.app/api/apps/${APP}/files/`, APP)).toBeNull();
  });
  it('refuses an explicit port, encoded traversal and http', () => {
    expect(normalizeImageUrl(`https://media.base44.app:8443/api/apps/${APP}/files/a.png`, APP)).toBeNull();
    expect(normalizeImageUrl(`https://media.base44.app/api/apps/${APP}/files/%2e%2e/%2e%2e/x.png`, APP)).toBeNull();
    expect(normalizeImageUrl(`http://media.base44.app/api/apps/${APP}/files/a.png`, APP)).toBeNull();
  });
});

describe('fix 5: CORS grants only exact hosts', () => {
  it('grants the custom domain and the published app host', () => {
    setEnv({});
    for (const o of ['https://404x1.xyz', 'https://www.404x1.xyz', 'https://404x1.base44.app']) expect(allowedOrigin(o)).toBe(o);
  });
  it('refuses any other .base44.app or .vercel.app host, http and odd ports', () => {
    setEnv({});
    for (const o of ['https://evil.base44.app', 'https://other-app.base44.app', 'https://anything.vercel.app', 'https://404x1.vercel.app',
      'http://404x1.xyz', 'https://404x1.xyz:8443', 'https://404x1.xyz.evil.example', 'null']) expect(allowedOrigin(o), o).toBeNull();
  });
  it('grants this app\'s own preview and checkpoint hosts only', () => {
    setEnv({});
    expect(isOwnPreviewHost(`preview--${APP}.base44.app`)).toBe(true);
    expect(isOwnPreviewHost(`checkpoint--${APP}--abc123.base44.app`)).toBe(true);
    expect(allowedOrigin(`https://checkpoint--${APP}--abc123.base44.app`)).toBe(`https://checkpoint--${APP}--abc123.base44.app`);
    expect(isOwnPreviewHost('preview--0123456789abcdef01234567.base44.app')).toBe(false);
    expect(isOwnPreviewHost(`evil--${APP}.base44.app`)).toBe(false);
    expect(isOwnPreviewHost(`preview--${APP}.evil.base44.app`)).toBe(false);
    expect(allowedOrigin(`https://preview--${APP}x.base44.app`)).toBeNull();
  });
  it('grants localhost only when AUTH_ALLOW_LOCAL_ORIGINS is 1', () => {
    setEnv({});
    expect(allowedOrigin('http://localhost:5173')).toBeNull();
    setEnv({ AUTH_ALLOW_LOCAL_ORIGINS: 'yes' });
    expect(allowedOrigin('http://127.0.0.1:5173')).toBeNull();
    setEnv({ AUTH_ALLOW_LOCAL_ORIGINS: '1' });
    expect(allowedOrigin('http://localhost:5173')).toBe('http://localhost:5173');
    expect(allowedOrigin('http://127.0.0.1:4173')).toBe('http://127.0.0.1:4173');
  });
});

describe('fix 2: rate limiter keyed by client IP with bounded, non-resetting memory', () => {
  const req = (headers) => new Request('http://isolated.local/x', { method: 'POST', headers });
  it('reads cf-connecting-ip, then the first x-forwarded-for entry, then x-real-ip', () => {
    expect(clientIp(req({ 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '198.51.100.1', 'x-real-ip': '192.0.2.1' }))).toBe('203.0.113.7');
    expect(clientIp(req({ 'x-forwarded-for': '198.51.100.1, 10.0.0.1', 'x-real-ip': '192.0.2.1' }))).toBe('198.51.100.1');
    expect(clientIp(req({ 'x-real-ip': '2001:DB8::1' }))).toBe('2001:db8::1');
    expect(clientIp(req({ 'x-forwarded-for': '<script>' }))).toBeNull();
  });
  it('keys by IP, falling back to the Origin header only when no address is reported', () => {
    expect(clientKey(req({ origin: 'https://404x1.xyz', 'cf-connecting-ip': '203.0.113.7' }))).toBe('ip:203.0.113.7');
    expect(clientKey(req({ origin: 'https://404x1.xyz' }))).toBe('o:https://404x1.xyz');
    expect(clientKey(req({}), 'given')).toBe('o:given');
  });
  it('refuses at the limit and frees the budget as the window slides', () => {
    const l = createLimiter(1000);
    for (let i = 0; i < 3; i++) expect(l.allow('k', 3, 10_000)).toBe(true);
    expect(l.allow('k', 3, 10_500)).toBe(false);
    expect(l.allow('k', 3, 11_001)).toBe(true);
  });
  it('a sprayed flood of new keys neither resets a throttled caller nor grows without bound', () => {
    // The old limiter cleared its whole table past 5,000 keys, handing a throttled caller a fresh budget.
    const l = createLimiter(60_000, 5000);
    const t = 1_000_000;
    for (let i = 0; i < 5; i++) l.allow('victim', 5, t);
    for (let i = 0; i < 6000; i++) {
      l.allow(`spray-${i}`, 5, t + 1);
      if (i % 100 === 0) expect(l.allow('victim', 5, t + 1)).toBe(false);
      expect(l.size()).toBeLessThanOrEqual(5000);
    }
    expect(l.allow('victim', 5, t + 2)).toBe(false);
  });
  it('drops expired keys before live ones', () => {
    const l = createLimiter(1000, 10);
    for (let i = 0; i < 10; i++) l.allow(`old-${i}`, 1, 0);
    l.allow('live', 1, 5000);
    for (let i = 0; i < 5; i++) l.allow(`new-${i}`, 1, 5000);
    expect(l.allow('live', 1, 5000)).toBe(false);
    expect(l.size()).toBeLessThanOrEqual(10);
  });
});

describe('fix 2: minimum account age for tips and conversion', () => {
  it(`is ${MIN_ACCOUNT_AGE_DAYS} days, measured from the platform's created_date, failing closed`, () => {
    expect(MIN_ACCOUNT_AGE_DAYS).toBe(7);
    const now = Date.parse('2026-12-19T12:00:00.000Z');
    expect(accountOldEnough({ created_date: new Date(now - 7 * DAY).toISOString() }, now)).toBe(true);
    expect(accountOldEnough({ created_date: new Date(now - 7 * DAY + 1000).toISOString() }, now)).toBe(false);
    expect(accountOldEnough({}, now)).toBe(false);
    expect(accountOldEnough({ created_date: 'not a date' }, now)).toBe(false);
    expect(accountTooNewMessage({ created_date: '2026-12-18T00:00:00.000Z' }, 'tip RP')).toMatch(/7 days old.*2026-12-25/);
  });
});

describe('fix 1: a deleted message keeps no content', () => {
  it('the deletion write blanks the text, image and quote', () => {
    expect(redactDeletedMessage('mod_1')).toEqual({ is_deleted: true, deleted_by: 'mod_1', message: '', image_url: null, has_image: false, reply_to_message: null });
  });
  it('the clean-up script writes exactly the fields the backend writes', () => {
    expect({ ...SCRIPT_FIELDS }).toEqual({ ...DELETED_MESSAGE_FIELDS });
  });
  it('the clean-up script is a dry run by default, reports counts only, and blanks rows only with apply', async () => {
    fake.resetDb();
    const E = fake.createClientFromRequest().asServiceRole.entities;
    const secret = 'private words that must not survive';
    const gone = fake.seed('Message', { player_id: 'p1', username: 'u1', message: secret, is_deleted: true, has_image: true, image_url: 'https://media.base44.app/x.png' });
    fake.seed('Message', { player_id: 'p2', username: 'u2', message: 'a reply', reply_to_message_id: gone.id, reply_to_message: secret });
    fake.seed('Message', { player_id: 'p3', username: 'u3', message: '', is_deleted: true });
    fake.seed('Message', { player_id: 'p4', username: 'u4', message: 'still here' });

    const dry = await redactDeletedMessages(E);
    expect(dry).toMatchObject({ apply: false, deleted_rows: 2, deleted_rows_with_content: 1, quotes_of_deleted: 1, redacted: 0 });
    expect(JSON.stringify(dry)).not.toContain(secret);
    expect(fake.dump('Message').filter((m) => JSON.stringify(m).includes(secret))).toHaveLength(2);

    const done = await redactDeletedMessages(E, { apply: true });
    expect(done).toMatchObject({ apply: true, redacted: 1, quotes_redacted: 1, failed: 0 });
    expect(fake.dump('Message').some((m) => JSON.stringify(m).includes(secret))).toBe(false);
    expect(fake.dump('Message').find((m) => m.message === 'still here')).toBeTruthy();
    expect(await redactDeletedMessages(E)).toMatchObject({ deleted_rows_with_content: 0, quotes_of_deleted: 0 });
  });
  it('the script never writes without --apply and prints no message text', () => {
    const src = fs.readFileSync(path.join(ROOT, 'tools/redact-deleted-messages.mjs'), 'utf8');
    expect(src).toMatch(/process\.argv\.includes\('--apply'\)/);
    expect(src).not.toMatch(/console\.(log|error)\([^)]*\.message\b(?!s)/);
  });
});

describe('fix 3: a banned staff member is not staff', () => {
  it('isActiveStaff refuses a banned role holder and a non-staff role', () => {
    expect(isActiveStaff({ user_role: 'admin' })).toBe(true);
    expect(isActiveStaff({ user_role: 'admin', is_banned: true })).toBe(false);
    expect(isActiveStaff({ user_role: 'member' })).toBe(false);
    expect(isActiveStaff(null)).toBe(false);
  });
});

describe('fix 8: the sign-in signing key never falls back to CRON_SECRET', () => {
  it('returns null (fail closed) when only CRON_SECRET is set', () => {
    setEnv({ CRON_SECRET: 'cron-only-value' });
    expect(messageSecret()).toBeNull();
    setEnv({ CRON_SECRET: 'cron-only-value', AUTH_CHALLENGE_SECRET: 'dedicated' });
    expect(messageSecret()).toBe('dedicated');
  });
});

describe('fixes 6, 7 and 11: repository state', () => {
  const jsonc = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  it('ModerationLog creation is admin-only, written exactly like the other entities', () => {
    expect(jsonc('base44/entities/ModerationLog.jsonc').rls.create).toEqual(jsonc('base44/entities/Message.jsonc').rls.create);
    expect(jsonc('base44/entities/ModerationLog.jsonc').rls.create).toEqual({ user_condition: { role: 'admin' } });
  });
  it('the retired Base44 agent definitions are gone', () => {
    expect(fs.existsSync(path.join(ROOT, 'base44/agents'))).toBe(false);
  });
  it('every backend function pins the same @base44/sdk version', () => {
    const dir = path.join(ROOT, 'base44/functions');
    const versions = new Set();
    for (const fn of fs.readdirSync(dir)) {
      const file = path.join(dir, fn, 'entry.ts');
      if (!fs.existsSync(file)) continue;
      for (const m of fs.readFileSync(file, 'utf8').matchAll(/npm:@base44\/sdk@([0-9.]+)/g)) versions.add(m[1]);
    }
    expect([...versions]).toEqual(['0.8.60']);
  });
});
