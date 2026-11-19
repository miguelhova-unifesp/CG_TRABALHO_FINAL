// Dados de corrida gerados da spline (regra 5): waypoints da IA, checkpoints, pontos de respawn,
// grid de largada e trecho do tunel. Sem malha, sem cena: usado pela simulacao e pelos testes.
import { GRID, TRACK_LAYOUT } from '../config/tuning.js';
import { sampleIndexAt, samplePose, wrapArc } from './trackGeometry.js';

/**
 * Pontos igualmente espacados em arco, em arrays planos.
 * @typedef {object} ArcPoints
 * @property {number} count
 * @property {Float64Array} s arco (m)
 * @property {Float64Array} x
 * @property {Float64Array} z
 * @property {Float64Array} heading heading da tangente (rad, frente = (sin h, cos h))
 */

/**
 * @typedef {object} TrackLayout
 * @property {number} length comprimento da volta (m)
 * @property {number} width largura do asfalto (m)
 * @property {ArcPoints & { curvature: Float64Array }} waypoints linha central, TRACK_LAYOUT.waypointCount
 *   pontos; curvature com sinal (1/m, + = esquerda) - a IA usa para a velocidade-alvo
 * @property {Float64Array} checkpoints arco de cada checkpoint (m), em ordem; [0] = 0 = linha de chegada
 * @property {ArcPoints} respawns pontos de respawn na linha central, a cada TRACK_LAYOUT.respawnSpacing m
 * @property {Array<{ x: number, z: number, heading: number, s: number }>} grid 4 vagas; [0] = pole
 * @property {{ start: number, end: number, first: number, last: number } | null} tunnel arco (m) e
 *   indices das amostras cobertas pelo tunel
 */

/** n pontos com espacamento length / n a partir de s = 0. */
function arcPoints(samples, n) {
  const pts = {
    count: n,
    s: new Float64Array(n),
    x: new Float64Array(n),
    z: new Float64Array(n),
    heading: new Float64Array(n),
  };
  const pose = { x: 0, z: 0, heading: 0 };
  for (let k = 0; k < n; k++) {
    const s = (samples.length * k) / n;
    samplePose(samples, s, 0, pose);
    pts.s[k] = s;
    pts.x[k] = pose.x;
    pts.z[k] = pose.z;
    pts.heading[k] = pose.heading;
  }
  return pts;
}

/**
 * Vaga do grid: fileiras de 2 atras da linha (s < 0). Slot par = direita, impar = esquerda
 * (+X local = esquerda), e o da esquerda fica GRID.stagger mais atras (grid escalonado).
 * @param {import('./trackGeometry.js').TrackSamples} samples
 * @param {number} slot 0 = pole
 */
export function gridSlot(samples, slot) {
  const row = slot >> 1;
  const left = slot & 1;
  const back = GRID.firstRow + row * GRID.rowGap + (left ? GRID.stagger : 0);
  const s = wrapArc(samples, -back);
  const pose = samplePose(samples, s, left ? GRID.lateralOffset : -GRID.lateralOffset);
  return { ...pose, s };
}

/**
 * @param {import('./trackGeometry.js').TrackSamples} samples
 * @param {import('./trackData.js').TrackData} data
 * @returns {TrackLayout}
 */
export function createTrackLayout(samples, data) {
  const L = samples.length;

  const waypoints = arcPoints(samples, TRACK_LAYOUT.waypointCount);
  const curvature = new Float64Array(waypoints.count);
  for (let k = 0; k < waypoints.count; k++) {
    // curvatura da amostra mais proxima (amostras a ~2 m, waypoints a ~7,7 m)
    const i = sampleIndexAt(samples, waypoints.s[k]);
    const n = (i + 1) % samples.count;
    const nearer = waypoints.s[k] - samples.dist[i] < (n === 0 ? L : samples.dist[n]) - waypoints.s[k] ? i : n;
    curvature[k] = samples.curvature[nearer];
  }

  const checkpoints = new Float64Array(TRACK_LAYOUT.checkpointCount);
  for (let k = 0; k < checkpoints.length; k++) checkpoints[k] = (L * k) / checkpoints.length;

  const respawns = arcPoints(samples, Math.max(1, Math.round(L / TRACK_LAYOUT.respawnSpacing)));

  const grid = [0, 1, 2, 3].map((slot) => gridSlot(samples, slot));

  let tunnel = null;
  if (data.tunnel) {
    const { start, end } = data.tunnel;
    let first = sampleIndexAt(samples, start);
    if (samples.dist[first] < start) first++;
    const last = sampleIndexAt(samples, end);
    tunnel = { start, end, first, last };
  }

  return { length: L, width: samples.width, waypoints: { ...waypoints, curvature }, checkpoints, respawns, grid, tunnel };
}
