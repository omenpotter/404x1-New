#!/bin/bash
# Starts the isolated end-to-end environment: the real backend handlers on an in-memory database (:8787) and the app dev server (:5174)
# proxying /api to it. Synthetic data only; nothing reaches Base44. Stop with: pkill -f '[h]arness/server.js'; pkill -f '[v]ite.e2e.config'
cd "$(dirname "$0")/.."
pkill -f "[h]arness/server.js" 2>/dev/null; pkill -f "[v]ite.e2e.config" 2>/dev/null
nohup node tests/harness/server.js 8787 > /tmp/e2e-harness.log 2>&1 &
VITE_BASE44_APP_ID=6988b1920d2dc3e06784fc73 VITE_BASE44_APP_HOST=http://localhost:5174 nohup npx vite --config vite.e2e.config.js > /tmp/e2e-vite.log 2>&1 &
sleep 8
curl -s -o /dev/null -w "vite %{http_code}\n" localhost:5174/; curl -s -X POST localhost:8787/__reset; echo
