#!/usr/bin/env bash
# Regenerate public/aidan-shain-resume.pdf from the built /resume/ page.
# Vercel only runs `astro build`, so the PDF is committed and has to be
# rebuilt by hand whenever the resume copy changes.
set -euo pipefail

cd "$(dirname "$0")/.."
PORT="${PORT:-4173}"

npm run build >/dev/null

python3 -m http.server "$PORT" --bind 127.0.0.1 --directory dist >/dev/null 2>&1 &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null || true' EXIT
sleep 1

chromium --headless=new --no-sandbox --disable-gpu --hide-scrollbars \
  --no-pdf-header-footer --virtual-time-budget=4000 \
  --print-to-pdf=public/aidan-shain-resume.pdf \
  "http://127.0.0.1:${PORT}/resume/"

npm run build >/dev/null
echo "wrote public/aidan-shain-resume.pdf ($(pdfinfo public/aidan-shain-resume.pdf | awk '/^Pages/{print $2}') page)"
