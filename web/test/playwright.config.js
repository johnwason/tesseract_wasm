const path = require('node:path');
const { defineConfig } = require('@playwright/test');

const W = path.resolve(__dirname, '../..');

const out = process.env.WEB_TEST_OUTPUT || `${W}/build/web-test`;

module.exports = defineConfig({
  testDir: __dirname,
  testMatch: /.*\.spec\.js/,
  outputDir: `${out}/results`,
  timeout: 240000,
  expect: { timeout: 120000 },
  workers: 1,
  reporter: [['list']],
  // The site served with the isolation headers, and without them as on GitHub Pages
  webServer: [
    { command: `python3 ${W}/web/serve.py ${W}/build/web 8123`, url: 'http://127.0.0.1:8123/index.html',
      reuseExistingServer: false, timeout: 30000 },
    { command: `python3 ${W}/web/serve.py ${W}/build/web 8124 --no-isolation`,
      url: 'http://127.0.0.1:8124/index.html', reuseExistingServer: false, timeout: 30000 },
  ],
  projects: [
    { name: 'headers', use: { baseURL: 'http://127.0.0.1:8123/' } },
    { name: 'pages', use: { baseURL: 'http://127.0.0.1:8124/' } },
  ],
  use: {
    viewport: { width: 1280, height: 800 },
    // Software WebGL: containers have no GPU
    launchOptions: {
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist',
             '--enable-unsafe-swiftshader'],
    },
  },
});
