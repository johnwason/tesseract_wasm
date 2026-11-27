// Page logic: talks to the planning worker, and feeds its output to the unmodified three.js viewer
// client in the iframe (documents through the service worker cache, updates through postMessage).
const ROBOTS = {
  iiwa: {
    urdfPath: '/share/tesseract/support/urdf/lbr_iiwa_14_r820.urdf',
    srdfPath: '/share/tesseract/support/urdf/lbr_iiwa_14_r820.srdf',
    group: 'manipulator', tcp: 'tool0',
    start: [0, 0, 0, -1.57, 0, 0, 0], goal: [0.5, 0.4, 0, -1.2, 0, 0.8, 0],
  },
  abb: {
    urdfPath: '/share/tesseract/support/urdf/abb_irb2400.urdf',
    srdfPath: '/share/tesseract/support/urdf/abb_irb2400.srdf',
    group: 'manipulator', tcp: 'tool0',
    start: [0, 0, 0, 0, 0, 0], goal: [0.8, 0.3, -0.2, 0.5, 0.6, 0],
  },
};
const CACHE = 'tesseract-viewer-state';
const $ = (id) => document.getElementById(id);
const state = { robot: null, info: null, start: null, etag: 0, busy: false, viewerStarted: false };

// --- Worker RPC ---------------------------------------------------------------------------------
const worker = new Worker(new URL('worker.mjs', import.meta.url), { type: 'module' });
let nextId = 0;
const pending = new Map();
worker.onmessage = ({ data }) => {
  if (data.log) {
    if (!/\[warning\]/.test(data.text)) (data.log === 'error' ? console.error : console.log)(`[tesseract] ${data.text}`);
    return;
  }
  const p = pending.get(data.id);
  pending.delete(data.id);
  if (data.ok) p.resolve(data.value); else p.reject(new Error(data.error));
};
worker.onerror = (e) => setStatus(`Worker error: ${e.message}`, 'bad');
function rpc(type, args) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, type, args });
  });
}

// --- Viewer bridge ------------------------------------------------------------------------------
async function putDocument(name, body, type) {
  const cache = await caches.open(CACHE);
  state.etag += 1;
  const etag = `"${state.etag}"`;
  await cache.put(name, new Response(body, { headers: { 'Content-Type': type, ETag: etag } }));
  return etag;
}

async function waitForViewer(ready, what) {
  const t0 = performance.now();
  while (!ready()) {
    if (performance.now() - t0 > 60000) throw new Error(`Viewer did not ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function applyViewerUpdate(update) {
  const sceneEtag = update.scene ? await putDocument('tesseract_scene.gltf', update.scene, 'model/gltf+json') : null;
  // The client refetches the trajectory after every scene load, so a new scene must not keep the old one
  const trajectory = update.trajectory ?? (update.scene ? JSON.stringify({ joint_names: [], trajectory: [] }) : null);
  if (trajectory) await putDocument('tesseract_trajectory.json', trajectory, 'application/json');
  let messages = update.messages;
  if (!state.viewerStarted && update.scene) {
    // The client loads the scene itself on startup, so drop the refresh it would otherwise repeat
    await startViewer();
    messages = messages.filter((m) => JSON.parse(m).command !== 'refresh_scene');
  }
  if (!state.viewerStarted) return;
  const viewer = $('viewer').contentWindow;
  for (const msg of messages) {
    viewer.postMessage(msg, location.origin);
    // Later messages refer to the new scene's joints, so let the client finish loading it first
    if (sceneEtag && JSON.parse(msg).command === 'refresh_scene') {
      await waitForViewer(() => viewer.tesseract_viewer._scene_etag === sceneEtag, 'load the new scene');
    }
  }
}

async function prepareViewer() {
  await navigator.serviceWorker.register('sw.js');
  await navigator.serviceWorker.ready;
  const cache = await caches.open(CACHE);
  await Promise.all((await cache.keys()).map((k) => cache.delete(k)));
  await putDocument('tesseract_markers.json', JSON.stringify({ markers: [] }), 'application/json');
}

// Started once the first scene is in the cache. ?noupdate stops the client polling for the trajectory
// and markers; the page pushes those as messages.
async function startViewer() {
  const frame = $('viewer');
  await new Promise((resolve) => { frame.onload = resolve; frame.src = 'viewer/index.html?noupdate=true'; });
  await waitForViewer(() => frame.contentWindow.tesseract_viewer?._root_env?.children.length > 0, 'load the scene');
  state.viewerStarted = true;
}

// --- UI -----------------------------------------------------------------------------------------
function setStatus(text, cls = '') {
  $('status').textContent = text;
  $('status').className = cls;
}

function setBusy(busy) {
  state.busy = busy;
  for (const id of ['plan', 'random', 'robot', 'pipeline']) $(id).disabled = busy;
}

function renderJoints(info, goal) {
  const box = $('joints');
  box.replaceChildren();
  info.joint_names.forEach((name, i) => {
    const row = document.createElement('div');
    row.className = 'joint';
    const lo = info.lower[i], hi = info.upper[i];
    row.innerHTML = `<span>${name}</span><input type="range" min="${lo}" max="${hi}" step="0.01"><span></span>`;
    const slider = row.querySelector('input'), value = row.querySelector('span:last-child');
    slider.value = Math.min(hi, Math.max(lo, goal[i] ?? 0));
    slider.dataset.joint = name;
    value.textContent = Number(slider.value).toFixed(2);
    slider.oninput = () => { value.textContent = Number(slider.value).toFixed(2); };
    box.appendChild(row);
  });
}

const goalValues = () => [...$('joints').querySelectorAll('input')].map((s) => Number(s.value));

function renderTasks(tasks) {
  $('tasks').replaceChildren(...tasks.map((t) => {
    const d = document.createElement('div');
    const cls = t.status_code === 1 ? 's1' : t.status_code === 0 ? 's0' : 'sx';
    d.innerHTML = `<span></span><span class="${cls}"></span>`;
    d.firstChild.textContent = t.name;
    d.lastChild.textContent = t.message || String(t.status_code);
    return d;
  }));
}

async function loadRobot(key) {
  setBusy(true);
  setStatus('Loading robot…');
  const robot = ROBOTS[key];
  try {
    const r = await rpc('loadRobot', robot);
    state.robot = robot;
    state.info = r.info;
    state.start = robot.start.slice();
    renderJoints(r.info, robot.goal);
    await applyViewerUpdate(r.viewer);
    const s = await rpc('setJoints', { names: r.info.joint_names, values: state.start });
    await applyViewerUpdate(s.viewer);
    setStatus(`Loaded ${key} in ${r.load_ms.toFixed(0)} ms (${r.info.joint_names.length} joints)`, 'ok');
  } catch (e) {
    setStatus(`Failed to load robot: ${e.message}`, 'bad');
  } finally {
    setBusy(false);
  }
}

async function plan() {
  const pipeline = $('pipeline').value;
  const goal = goalValues();
  setBusy(true);
  setStatus(`Planning with ${pipeline}…`);
  try {
    const { result, viewer } = await rpc('planJoint', {
      pipeline, group: state.robot.group, tcp: state.robot.tcp, start: state.start, goal,
    });
    renderTasks(result.tasks);
    window.lastResult = result;
    if (result.success) {
      await applyViewerUpdate(viewer);
      setStatus(`${pipeline}: success\n${result.num_states} states, ${result.duration.toFixed(2)} s motion\n` +
                `planned in ${result.planning_ms.toFixed(0)} ms`, 'ok');
      state.start = goal;
    } else {
      const failed = result.tasks.filter((t) => t.status_code !== 1 && t.status_code !== 0).map((t) => t.name);
      setStatus(`${pipeline}: failed${result.error ? `\n${result.error}` : ''}` +
                (failed.length ? `\nFailing tasks: ${failed.join(', ')}` : ''), 'bad');
    }
  } catch (e) {
    setStatus(`Planning error: ${e.message}`, 'bad');
  } finally {
    setBusy(false);
  }
}

function randomGoal() {
  for (const s of $('joints').querySelectorAll('input')) {
    const lo = Number(s.min), hi = Number(s.max), mid = (lo + hi) / 2, half = (hi - lo) / 2;
    s.value = (mid + (Math.random() - 0.5) * half).toFixed(2); // inner half of the range
    s.dispatchEvent(new Event('input'));
  }
}

// Threads need cross-origin isolation. Hosts that cannot send the COOP/COEP headers (GitHub Pages) get
// them from the service worker, which only applies after it controls the page, hence one reload.
async function ensureIsolation() {
  const RELOADED = 'tesseract-wasm-isolation-reload';
  const flag = (op, ...a) => { try { return sessionStorage[op](RELOADED, ...a); } catch { return null; } };
  if (crossOriginIsolated) {
    flag('removeItem');
    return true;
  }
  if (!('serviceWorker' in navigator) || flag('getItem')) return false;
  await navigator.serviceWorker.register('sw.js');
  await navigator.serviceWorker.ready;
  flag('setItem', '1');
  location.reload();
  return new Promise(() => {}); // the reload replaces this page
}

async function main() {
  if (!(await ensureIsolation())) {
    setStatus('This page needs cross-origin isolation for WebAssembly threads, and this browser did not ' +
              'allow the service worker that provides it.', 'bad');
    return;
  }
  setBusy(true);
  const [init] = await Promise.all([rpc('init'), prepareViewer()]);
  const select = $('pipeline');
  const preferred = ['TrajOptPipeline', 'TrajOptIfoptPipeline', 'FreespacePipeline', 'OMPLPipeline'];
  for (const p of [...preferred, ...init.pipelines.filter((p) => !preferred.includes(p) &&
                                                             !p.startsWith('Raster') && !p.startsWith('Cartesian'))]) {
    if (init.pipelines.includes(p)) select.add(new Option(p, p));
  }
  window.tesseractInit = init;
  $('robot').onchange = () => loadRobot($('robot').value);
  $('plan').onclick = plan;
  $('random').onclick = randomGoal;
  await loadRobot($('robot').value);
  document.body.dataset.ready = 'true';
}

main().catch((e) => setStatus(`Startup failed: ${e.message}`, 'bad'));
