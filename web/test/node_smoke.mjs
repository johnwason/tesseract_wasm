// Node smoke test for the embind module: node web/test/node_smoke.mjs <build dir>
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = process.argv[2] || fileURLToPath(new URL('../../build/bindings', import.meta.url));
const { default: createTesseract } = await import(pathToFileURL(path.join(dir, 'tesseract_wasm.mjs')).href);

const t0 = performance.now();
const M = await createTesseract({ locateFile: (f) => path.join(dir, f) });
console.log(`module ready in ${(performance.now() - t0).toFixed(0)} ms`);

function call(fn) {
  try { return fn(); }
  catch (e) { throw new Error(typeof e === 'number' ? M.exceptionMessage(e) : (M.getExceptionMessage ? M.getExceptionMessage(e).join(': ') : String(e))); }
}
const vec = (a) => { const v = new M.VectorDouble(); a.forEach((x) => v.push_back(x)); return v; };

const planner = call(() => new M.Planner('package://tesseract_planning/task_composer/config/task_composer_plugins.yaml'));
const urdf = M.FS.readFile('/share/tesseract/support/urdf/lbr_iiwa_14_r820.urdf', { encoding: 'utf8' });
const srdf = M.FS.readFile('/share/tesseract/support/urdf/lbr_iiwa_14_r820.srdf', { encoding: 'utf8' });
console.log('environment', call(() => planner.loadEnvironment(urdf, srdf)));
const info = JSON.parse(call(() => planner.groupInfo('manipulator')));
console.log('joints', info.joint_names.join(','));
const pipes = planner.pipelines(); const names = []; for (let i = 0; i < pipes.size(); ++i) names.push(pipes.get(i));
console.log(`${names.length} pipelines, e.g.`, names.filter((n) => n.endsWith('Pipeline')).join(','));

const gltf = planner.sceneGltf();
console.log(`scene glTF ${(gltf.length / 1e6).toFixed(1)} MB`);

let failed = false;
const start = [0, 0, 0, -1.57, 0, 0, 0];
const goal = [0.5, 0.4, 0, -1.2, 0, 0.8, 0];
for (const p of ['TrajOptPipeline', 'TrajOptIfoptPipeline', 'OMPLPipeline', 'FreespacePipeline']) {
  const r = JSON.parse(call(() => planner.planJoint(p, 'manipulator', 'tool0', vec(start), vec(goal))));
  const bad = r.tasks.filter((t) => t.status_code !== 1 && t.status_code !== 0);
  if (r.error) console.log(`${p}: error: ${r.error}`);
  console.log(`${p}: success=${r.success} states=${r.num_states} duration=${(r.duration ?? 0).toFixed(2)}s planning=${r.planning_ms.toFixed(0)}ms` +
              (bad.length ? ` failing tasks: ${bad.map((t) => `${t.name}(${t.message})`).join('; ')}` : ''));
  if (!r.success || r.num_states < 2) failed = true;
}
const cart = JSON.parse(call(() => planner.planCartesian('TrajOptPipeline', 'manipulator', 'tool0', vec(start), vec([0.2, 0.2, 1.0]), vec([1, 0, 0, 0]))));
console.log(`Cartesian TrajOpt: success=${cart.success} states=${cart.num_states} planning=${cart.planning_ms.toFixed(0)}ms`, cart.error || '', cart.tasks.filter((t) => t.status_code !== 1 && t.status_code !== 0).map((t) => `${t.name}(${t.status_code}: ${t.message})`).join('; '));
if (!cart.success) failed = true;

const traj = JSON.parse(planner.trajectoryJson());
console.log('trajectory json keys', Object.keys(traj).join(','), 'points', traj.trajectory?.length);
const msgs = JSON.parse(planner.takeViewerMessages()).map((m) => JSON.parse(m).command);
console.log('viewer messages', msgs.join(','));
process.exit(failed ? 1 : 0);
