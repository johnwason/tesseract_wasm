#!/bin/bash
# Assemble the site and run the Playwright test. Run with:
#   TESSERACT_WASM_IMAGE=localhost/tesseract-wasm-browser:latest ./podman.sh wasm/scripts/test_browser.sh
# Outside the browser image, set PLAYWRIGHT_DIR (and NODE_PATH) to a directory with @playwright/test installed.
set -euo pipefail
W="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
$W/web/build_dist.sh
mkdir -p $W/build/web-test
cd "${PLAYWRIGHT_DIR:-/opt/playwright}"
npx playwright test --config $W/web/test/playwright.config.js "$@"
