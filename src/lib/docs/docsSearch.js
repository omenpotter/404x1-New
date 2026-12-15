import { SEARCH_INDEX } from './docsContent';

// Docs search: every word must appear (in the section title, card heading or text). Card-level matches come before
// individual table rows, so the overview of a topic is listed first. Shared by the Docs page and its tests.
export const searchTerms = (q) => String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);

/** Matching index entries for `query`, or null when the query has no words. */
export function searchDocs(query) {
  const words = searchTerms(query);
  if (!words.length) return null;
  const out = [];
  for (const e of SEARCH_INDEX) {
    const hay = `${e.sectionTitle} ${e.heading} ${e.text}`.toLowerCase();
    if (words.every((w) => hay.includes(w))) out.push(e);
  }
  out.sort((a, b) => Number(!!a.row) - Number(!!b.row));
  return out;
}
