#!/bin/bash
# Assemble the site and run the Playwright test. Run with:
#   TESSERACT_WASM_IMAGE=localhost/tesseract-wasm-browser:latest ./podman.sh wasm/scripts/test_browser.sh
set -euo pipefail
/work/wasm/web/build_dist.sh
mkdir -p /work/wasm/build/web-test
cd /opt/playwright
npx playwright test --config /work/wasm/web/test/playwright.config.js "$@"
