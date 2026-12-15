// Writes (or, with --check, verifies) src/lib/docs/rewardData.generated.json from the canonical reward policy.
import fs from 'node:fs';
import { buildDocsData } from './lib/docsData.mjs';

export const DOCS_DATA_FILE = 'src/lib/docs/rewardData.generated.json';
const text = `${JSON.stringify(buildDocsData(), null, 2)}\n`;
if (process.argv.includes('--check')) {
  const current = fs.existsSync(DOCS_DATA_FILE) ? fs.readFileSync(DOCS_DATA_FILE, 'utf8') : '';
  if (current !== text) { console.error(`${DOCS_DATA_FILE} is out of date: run npm run docs:data`); process.exit(1); }
  console.log(`${DOCS_DATA_FILE} matches the canonical reward policy`);
} else {
  fs.writeFileSync(DOCS_DATA_FILE, text);
  console.log(`wrote ${DOCS_DATA_FILE}`);
}
