#!/usr/bin/env bash
# N default-settings Lighthouse runs (mobile preset = Lighthouse's own default; nothing is overridden) against a served build.
# usage: scripts/lighthouse-median.sh <url> <label> [runs=5] [mobile|desktop]
# env: LH (lighthouse binary), CHROME_PATH, LH_EXTRA (extra lighthouse flags, e.g. --blocked-url-patterns=...)
set -e
url=$1; label=$2; runs=${3:-5}; form=${4:-mobile}
LH=${LH:-/tmp/lh/node_modules/.bin/lighthouse}
out=docs/multichain/evidence/lighthouse/$label; mkdir -p "$out"
extra=""; [ "$form" = desktop ] && extra="--preset=desktop"
read -ra lhx <<<"${LH_EXTRA:-}"  # split on spaces, no filename expansion
for i in $(seq 1 "$runs"); do
  CHROME_PATH=${CHROME_PATH:-$(ls /opt/pw-browsers/chromium-*/chrome-linux64/chrome | head -1)} $LH "$url" $extra "${lhx[@]}" --only-categories=performance --chrome-flags="--headless --no-sandbox" --output=json --output-path="$out/run$i.json" --quiet >/dev/null 2>&1 || true
done
node -e '
const fs=require("fs");const d=process.argv[1];const rs=fs.readdirSync(d).filter(f=>/^run\d+\.json$/.test(f)).map(f=>JSON.parse(fs.readFileSync(d+"/"+f)));
const m=(k,f=x=>x)=>{const v=rs.map(r=>f(r.audits[k]?.numericValue)).filter(Number.isFinite).sort((a,b)=>a-b);return v.length?`${v[v.length>>1].toFixed(k==="cumulative-layout-shift"?3:0)} [${v[0].toFixed(k==="cumulative-layout-shift"?3:0)}-${v[v.length-1].toFixed(k==="cumulative-layout-shift"?3:0)}]`:"n/a"};
const sc=rs.map(r=>Math.round(r.categories.performance.score*100)).sort((a,b)=>a-b);
const s={runs:rs.length,scores:sc,median:sc[sc.length>>1],range:[sc[0],sc[sc.length-1]],FCP_ms:m("first-contentful-paint"),LCP_ms:m("largest-contentful-paint"),TBT_ms:m("total-blocking-time"),CLS:m("cumulative-layout-shift"),SI_ms:m("speed-index"),TTI_ms:m("interactive")};
fs.writeFileSync(d+"/summary.json",JSON.stringify(s,null,2));console.log(JSON.stringify(s));' "$out"
