// Loads the demo page in Chromium, plans with several task_composer pipelines inside the wasm module,
// and checks that the three.js viewer built the robot and received each trajectory.
const { test, expect } = require('@playwright/test');

const OUT = process.env.WEB_TEST_OUTPUT || require('node:path').resolve(__dirname, '../../build/web-test');
const shot = (name) => `${OUT}/${test.info().project.name}-${name}.png`;

test('plan in the browser and show the trajectory', async ({ page }) => {
  const external = [];
  const errors = [];
  await page.route((url) => !['127.0.0.1', 'localhost'].includes(url.hostname), (route) => {
    external.push(route.request().url());
    return route.abort();
  });
  page.on('pageerror', (e) => errors.push(`page: ${e.message}`));
  page.on('console', (m) => { if (!/websocket|No updated/i.test(m.text())) console.log(`[page ${m.type()}] ${m.text().slice(0, 2000)}`); });
  page.on('console', (m) => { if (m.type() === 'error' && !/websocket/i.test(m.text())) errors.push(`console: ${m.text()}`); });
  page.on('console', (m) => { if (/joint not found/.test(m.text())) errors.push(`viewer: ${m.text()}`); });
  let workers = 0;
  page.on('worker', (w) => {
    const n = workers++;
    w.on('console', (m) => console.log(`[worker ${n}] ${m.type()}: ${m.text()}`));
  });

  const t0 = Date.now();
  await page.goto('index.html');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
  const init = await page.evaluate(() => window.tesseractInit);
  console.log(`ready in ${Date.now() - t0} ms (module init ${init.init_ms.toFixed(0)} ms, ${init.threads} cores),`,
              `${init.pipelines.length} pipelines`);
  await expect(page.locator('#status')).toHaveClass('ok');

  // The viewer client loaded the robot scene from the service worker
  const frame = page.frame({ url: /viewer\/index\.html/ });
  await expect.poll(() => frame.evaluate(() => {
    let meshes = 0;
    window.tesseract_viewer._root_env.traverse((o) => { if (o.isMesh) meshes += 1; });
    return meshes;
  })).toBeGreaterThan(5);
  expect(await frame.evaluate(() => !!window.tesseract_viewer.findTesseractLink('link_7'))).toBe(true);
  await page.screenshot({ path: shot('loaded') });

  // Distinct goals, as each successful plan becomes the next start
  const goals = {
    TrajOptPipeline: [0.5, 0.4, 0, -1.2, 0, 0.8, 0],
    TrajOptIfoptPipeline: [-0.4, 0.3, 0.2, -1.0, 0.1, 0.6, 0.3],
    OMPLPipeline: [0.2, -0.3, 0, -1.4, 0, 0.5, 0],
  };
  const setGoal = (goal) => page.evaluate((g) => {
    document.querySelectorAll('#joints input').forEach((s, i) => { s.value = g[i]; s.dispatchEvent(new Event('input')); });
  }, goal);
  for (const [pipeline, goal] of Object.entries(goals)) {
    await page.selectOption('#pipeline', pipeline);
    await setGoal(goal);
    await page.click('#plan');
    await expect(page.locator('#plan')).toBeEnabled();
    const result = await page.evaluate(() => window.lastResult);
    console.log(`${pipeline}: success=${result.success} states=${result.num_states}`,
                `motion=${result.duration?.toFixed(2)}s planning=${result.planning_ms.toFixed(0)}ms`);
    expect(result.success, JSON.stringify(result.tasks.filter((t) => t.status_code < 0))).toBe(true);
    expect(result.num_states).toBeGreaterThan(1);
    expect(result.duration).toBeGreaterThan(0);
    await expect(page.locator('#status')).toHaveClass('ok');
    // The joint_trajectory message reached the client and it built an animation
    await expect.poll(() => frame.evaluate(() => window.tesseract_viewer._animation?.duration ?? 0))
      .toBeGreaterThan(0);
  }
  await page.waitForTimeout(1000);
  await page.screenshot({ path: shot('planned') });

  // A second robot replaces the scene
  await page.selectOption('#robot', 'abb');
  await expect(page.locator('#status')).toHaveText(/Loaded abb/);
  await expect.poll(() => frame.evaluate(() => !!window.tesseract_viewer.findTesseractLink('link_6') &&
                                               !window.tesseract_viewer.findTesseractLink('link_7'))).toBe(true);
  await page.click('#plan');
  await expect(page.locator('#plan')).toBeEnabled();
  const abb = await page.evaluate(() => window.lastResult);
  console.log(`ABB ${await page.inputValue("#pipeline")}: success=${abb.success} states=${abb.num_states} planning=${abb.planning_ms.toFixed(0)}ms`);
  expect(abb.success).toBe(true);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: shot('abb') });

  expect(external, 'requests left the machine').toEqual([]);
  expect(errors).toEqual([]);
});
