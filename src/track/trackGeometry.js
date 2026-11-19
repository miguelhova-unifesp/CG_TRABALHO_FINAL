// Amostragem da spline da pista: TrackData -> amostras igualmente espacadas (sem malha, sem cena).
import { CatmullRomCurve3, Vector3 } from 'three';
import { TRACK_GEN } from '../config/tuning.js';

/**
 * @typedef {object} TrackSamples
 * @property {number} count numero de amostras (o loop fecha da ultima para a primeira)
 * @property {number} width largura do asfalto (m)
 * @property {number} length comprimento da linha central (m)
 * @property {Float64Array} px posicao x de cada amostra (m)
 * @property {Float64Array} pz posicao z de cada amostra (m)
 * @property {Float64Array} tx tangente x (unitaria, sentido da corrida)
 * @property {Float64Array} tz tangente z
 * @property {Float64Array} lx vetor "esquerda" x (unitario) = tangente girada +90 graus em Y
 * @property {Float64Array} lz vetor "esquerda" z
 * @property {Float64Array} dist distancia acumulada ate a amostra (m)
 * @property {Float64Array} curvature curvatura com sinal (1/m, + = curva a esquerda = heading cresce)
 * @property {CatmullRomCurve3} curve curva original
 */

/**
 * @param {import('./trackData.js').TrackData} data
 * @param {number} [count] numero de amostras; sem ele, ~1 a cada TRACK_GEN.sampleSpacing metros
 * @returns {TrackSamples}
 */
export function buildTrackSamples(data, count = 0) {
  const curve = new CatmullRomCurve3(
    data.controlPoints.map(([x, z]) => new Vector3(x, 0, z)),
    true,
    'centripetal',
  );
  if (!count) {
    curve.arcLengthDivisions = 4000;
    count = Math.max(16, Math.round(curve.getLength() / TRACK_GEN.sampleSpacing));
  }
  curve.arcLengthDivisions = count * 8;

  const px = new Float64Array(count);
  const pz = new Float64Array(count);
  const tx = new Float64Array(count);
  const tz = new Float64Array(count);
  const lx = new Float64Array(count);
  const lz = new Float64Array(count);
  const dist = new Float64Array(count);

  const points = curve.getSpacedPoints(count);
  const tangent = new Vector3();
  for (let i = 0; i < count; i++) {
    px[i] = points[i].x;
    pz[i] = points[i].z;
    curve.getTangentAt(i / count, tangent);
    tangent.y = 0;
    tangent.normalize();
    tx[i] = tangent.x;
    tz[i] = tangent.z;
    // Esquerda de quem anda em +Z e +X (ver docs/DECISIONS.md): (tz, -tx)
    lx[i] = tangent.z;
    lz[i] = -tangent.x;
    if (i > 0) dist[i] = dist[i - 1] + Math.hypot(px[i] - px[i - 1], pz[i] - pz[i - 1]);
  }
  const length = dist[count - 1] + Math.hypot(px[0] - px[count - 1], pz[0] - pz[count - 1]);

  // Curvatura pela diferenca central das tangentes: sin(angulo) = t_a x t_b; heading crescente
  // (curva a esquerda) da produto vetorial negativo nessa convencao, dai o sinal trocado.
  const curvature = new Float64Array(count);
  const ds = length / count;
  for (let i = 0; i < count; i++) {
    const a = (i - 1 + count) % count;
    const b = (i + 1) % count;
    const cross = tx[a] * tz[b] - tz[a] * tx[b];
    curvature[i] = -Math.asin(Math.max(-1, Math.min(1, cross))) / (2 * ds);
  }

  return { count, width: data.width, length, px, pz, tx, tz, lx, lz, dist, curvature, curve };
}

/** s em [0, length). */
export function wrapArc(samples, s) {
  const L = samples.length;
  return ((s % L) + L) % L;
}

/**
 * Indice da amostra cujo segmento [i, i+1] contem o arco s (busca binaria em dist).
 * @param {TrackSamples} samples
 * @param {number} s (m), qualquer valor (e reduzido a [0, length))
 */
export function sampleIndexAt(samples, s) {
  s = wrapArc(samples, s);
  let lo = 0;
  let hi = samples.count - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples.dist[mid] <= s) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * Pose na pista: ponto a `lateral` metros a esquerda da linha central no arco s, com o heading da
 * tangente (frente = (sin h, cos h)). Interpola linearmente entre amostras. Nao aloca se `out` vier.
 * @param {TrackSamples} samples
 * @param {number} s (m)
 * @param {number} lateral (m, + = esquerda)
 * @param {{ x: number, z: number, heading: number }} [out]
 */
export function samplePose(samples, s, lateral = 0, out = { x: 0, z: 0, heading: 0 }) {
  const { count, px, pz, tx, tz, dist, length } = samples;
  s = wrapArc(samples, s);
  const i = sampleIndexAt(samples, s);
  const n = (i + 1) % count;
  const segEnd = n === 0 ? length : dist[n];
  const t = segEnd > dist[i] ? (s - dist[i]) / (segEnd - dist[i]) : 0;
  const x = px[i] + (px[n] - px[i]) * t;
  const z = pz[i] + (pz[n] - pz[i]) * t;
  let ux = tx[i] + (tx[n] - tx[i]) * t;
  let uz = tz[i] + (tz[n] - tz[i]) * t;
  const len = Math.hypot(ux, uz) || 1;
  ux /= len;
  uz /= len;
  // esquerda = tangente girada +90 graus em Y = (tz, -tx)
  out.x = x + uz * lateral;
  out.z = z - ux * lateral;
  out.heading = Math.atan2(ux, uz);
  return out;
}

/**
 * Amostra de maior curvatura (o grampo). Usada so pela camera de inspecao e pelo export de UV.
 * @param {TrackSamples} samples
 * @returns {number} indice da amostra
 */
export function tightestSampleIndex(samples) {
  let best = 0;
  let bestTurn = 0;
  for (let i = 0; i < samples.count; i++) {
    const n = (i + 1) % samples.count;
    // |t_i x t_(i+1)| = seno do angulo girado entre amostras
    const turn = Math.abs(samples.tx[i] * samples.tz[n] - samples.tz[i] * samples.tx[n]);
    if (turn > bestTurn) {
      bestTurn = turn;
      best = i;
    }
  }
  return best;
}
