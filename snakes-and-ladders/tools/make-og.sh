#!/bin/sh
# Renders the link-preview card and the home-screen icon into public/.
# Needs Google Chrome and the dev server running (deno run -A npm:vite).
set -e
cd "$(dirname "$0")/.."
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
URL="${URL:-http://localhost:5199}"
shot() { # url size out
  "$CHROME" --headless=new --hide-scrollbars --force-device-scale-factor=1 --enable-unsafe-swiftshader \
    --virtual-time-budget=8000 --window-size="$2" --screenshot="$3" "$1" >/dev/null 2>&1
}
shot "$URL/tools/og-card.html" 1200,630 public/og.png
shot "$URL/tools/touch-icon.html" 180,180 public/apple-touch-icon.png
echo "Wrote public/og.png and public/apple-touch-icon.png"
