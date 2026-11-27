// Runs the Tesseract wasm module off the main thread. Planning blocks while Taskflow threads work,
// which is allowed in a worker but not on the page's main thread.
import createTesseract from './tesseract_wasm.mjs';

let M = null;
let planner = null;

function message(e) {
  if (M && typeof e === 'number') return M.exceptionMessage(e);
  if (M && M.getExceptionMessage && e instanceof WebAssembly.Exception) {
    const [type, msg] = M.getExceptionMessage(e);
    M.decrementExceptionRefcount(e);
    return `${type}: ${msg}`;
  }
  return e && e.message ? e.message : String(e);
}

function vec(values) {
  const v = new M.VectorDouble();
  for (const x of values) v.push_back(x);
  return v;
}

function strings(v) {
  const out = [];
  for (let i = 0; i < v.size(); ++i) out.push(v.get(i));
  v.delete();
  return out;
}

// Viewer state after a call: the scene (when it changed) and the messages for the three.js client
// The trajectory document is only sent after a plan: the viewer state keeps the last one, which may
// belong to a previous robot
function viewerUpdate({ scene = false, trajectory = false } = {}) {
  const update = { messages: JSON.parse(planner.takeViewerMessages()) };
  if (scene) update.scene = planner.sceneGltf();
  if (trajectory) update.trajectory = planner.trajectoryJson();
  return update;
}

// Poll the planning thread from the event loop, so finished helper threads can return to the pool
async function jobResult() {
  while (!planner.jobDone()) await new Promise((resolve) => setTimeout(resolve, 5));
  return JSON.parse(planner.takeJobResult());
}

const handlers = {
  async init() {
    const t0 = performance.now();
    const log = (level) => (...args) => self.postMessage({ log: level, text: args.join(' ') });
    M = await createTesseract({ print: log('info'), printErr: log('error') });
    planner = new M.Planner('package://tesseract_planning/task_composer/config/task_composer_plugins.yaml');
    const pipelines = strings(planner.pipelines()).filter((n) => n.endsWith('Pipeline'));
    return { pipelines, init_ms: performance.now() - t0, threads: navigator.hardwareConcurrency };
  },

  loadRobot({ urdfPath, srdfPath, group }) {
    const urdf = M.FS.readFile(urdfPath, { encoding: 'utf8' });
    const srdf = M.FS.readFile(srdfPath, { encoding: 'utf8' });
    const t0 = performance.now();
    const env = JSON.parse(planner.loadEnvironment(urdf, srdf));
    const info = JSON.parse(planner.groupInfo(group));
    return { env, info, load_ms: performance.now() - t0, viewer: viewerUpdate({ scene: true }) };
  },

  setJoints({ names, values }) {
    const n = new M.VectorString();
    names.forEach((x) => n.push_back(x));
    planner.setJointPositions(n, vec(values));
    n.delete();
    return { viewer: viewerUpdate() };
  },

  async planJoint({ pipeline, group, tcp, start, goal }) {
    planner.startPlanJoint(pipeline, group, tcp, vec(start), vec(goal));
    return { result: await jobResult(), viewer: viewerUpdate({ trajectory: true }) };
  },

  async planCartesian({ pipeline, group, tcp, start, xyz, wxyz }) {
    planner.startPlanCartesian(pipeline, group, tcp, vec(start), vec(xyz), vec(wxyz));
    return { result: await jobResult(), viewer: viewerUpdate({ trajectory: true }) };
  },
};

self.onmessage = async (event) => {
  const { id, type, args } = event.data;
  try {
    const value = await handlers[type](args || {});
    self.postMessage({ id, ok: true, value });
  } catch (e) {
    self.postMessage({ id, ok: false, error: message(e) });
  }
};
