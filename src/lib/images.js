// Frontend mirror of the server image policy (base44/shared/images.ts).
//
// The server refuses a foreign image URL when a message is written, but rows written
// before that rule existed still hold whatever was pasted. Rendering only an app-owned
// storage URL keeps an old message from turning into a tracking request to a third party.
//
// Hosts are pinned exactly. A suffix match (any *.supabase.co or *.base44.app) would let
// anyone who owns another project or app on the same platform host an image that every
// reader's browser fetches, so only this app's own storage hosts are accepted, and each
// only under the path where this app's uploads live.
import { appParams } from '@/lib/app-params';

const DEFAULT_APP_ID = '6988b1920d2dc3e06784fc73';
const APP_ID = String(appParams?.appId || DEFAULT_APP_ID).toLowerCase();
const MAX_URL_LENGTH = 512;

// host -> path prefix (for a given app id) that an upload of that app must sit under.
const STORAGE_PATH_PREFIXES = {
  'qtrypzzcjebvfcihiynt.supabase.co': (id) => `/storage/v1/object/public/base44-prod/public/${id}/`,
  'media.base44.app': (id) => `/api/apps/${id}/files/`,
  'base44.app': (id) => `/api/apps/${id}/files/`,
  '404x1.base44.app': (id) => `/api/apps/${id}/files/`,
  'media.base44.com': (id) => `/images/public/${id}/`,
};

export const IMAGE_STORAGE_HOSTS = Object.freeze(Object.keys(STORAGE_PATH_PREFIXES));

export function safeImageSrc(raw, appId = APP_ID) {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value || value.length > MAX_URL_LENGTH) return null;
  if (value.includes('..') || /[\s<>"\\]/.test(value)) return null;
  // Encoded dots or separators could smuggle a different path past the prefix check.
  if (/%2e|%2f|%5c/i.test(value)) return null;

  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }

  if (url.protocol !== 'https:') return null;
  if (url.username || url.password || url.port) return null;

  const host = url.hostname.toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(STORAGE_PATH_PREFIXES, host)) return null;

  const prefix = STORAGE_PATH_PREFIXES[host](String(appId || DEFAULT_APP_ID).toLowerCase());
  const path = url.pathname.toLowerCase();
  if (!path.startsWith(prefix) || path.length === prefix.length) return null;

  return value;
}
