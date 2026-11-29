#!/usr/bin/env bash
# Regression check for a Next.js 15 image bug (fixed by patches/next+15.5.28.patch): when a visitor disconnected in the
# first few milliseconds of an image request, that image size stopped answering for everyone until the server restarted.
# Cuts off 60 fresh image requests at the moments that triggered it, then asks for each again; every one must answer.
# Usage: BASE=http://localhost:3000 bash scripts/test-image-abort.sh   (against a running production server, `next start`)
set -uo pipefail
BASE="${BASE:-http://localhost:3000}"
imgs=(site/hero-freezer.jpg site/hero-chef.jpg products/sotong.jpg)
widths=(640 828 1080 1366)
seed=$(( $(date +%s) % 40 ))
n=0; stuck=0
for r in $(seq 1 15); do
  for t in 0.003 0.004 0.005 0.006; do
    n=$((n + 1))
    img=${imgs[$((n % 3))]}; w=${widths[$((n % 4))]}; q=$(( (seed + n) % 99 + 1 ))
    url="$BASE/_next/image?url=%2Fimages%2F${img//\//%2F}&w=$w&q=$q"
    curl -s -m "$t" -H "Accept: image/avif,image/webp,*/*" -o /dev/null "$url"
    sleep 0.3
    code=$(curl -s -m 15 -H "Accept: image/avif,image/webp,*/*" -o /dev/null -w "%{http_code}" "$url")
    if [ "$code" != 200 ]; then stuck=$((stuck + 1)); echo "not answering after a cut-off request: $url ($code)"; fi
  done
done
if [ "$stuck" -gt 0 ]; then echo "FAIL: $stuck of $n image sizes stopped answering (is patches/next+*.patch applied?)"; exit 1; fi
echo "ok: $n image sizes still answer after a visitor cut off the first request"
