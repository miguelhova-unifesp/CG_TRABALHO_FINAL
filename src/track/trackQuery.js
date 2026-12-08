// Dado um ponto (x, z), descobre se ta no asfalto ou na grama, em que ponto da pista ele esta (s)
// e a distancia ate a linha central. Roda varias vezes por passo, entao nao aloca nada.
import { TRACK_GEN } from '../config/tuning.js';

/**
 @typedef {object} SurfaceInfo
 @property {boolean} onAsphalt
 @property {number} index segmento mais proximo (amostra inicial)
 @property {number} lateral distancia ate a linha central (m)
 @property {number} offset igual ao lateral mas com sinal (+ = esquerda, no sentido da corrida)
 @property {number} s posicao ao longo da pista (m), em [0, length)
 @property {number} lx vetor "esquerda" do segmento (x). Serve de normal do guard rail
 @property {number} lz vetor "esquerda" do segmento (z)
 */

/**
 @param {import('./trackGeometry.js').TrackSamples} samples
 @returns {{ surfaceAt: (x: number, z: number, hint: number, out: SurfaceInfo) => SurfaceInfo }}
 */
export function createTrackQuery(samples) {
  const { count, px, pz, dist, length } = samples;
  const half = samples.width / 2;
  const window = TRACK_GEN.surfaceSearchWindow;

  // distancia ao quadrado do ponto ate o segmento s -> s+1
  function segmentDist2(s, x, z) {
    const n = (s + 1) % count;
    const ax = px[s], az = pz[s];
    const dx = px[n] - ax, dz = pz[n] - az;
    const len2 = dx * dx + dz * dz;
    let t = len2 > 0 ? ((x - ax) * dx + (z - az) * dz) / len2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = ax + dx * t - x;
    const ez = az + dz * t - z;
    return ex * ex + ez * ez;
  }

  function search(x, z, from, span, best) {
    for (let k = -span; k <= span; k++) {
      const s = (((from + k) % count) + count) % count;
      const d2 = segmentDist2(s, x, z);
      if (d2 < best.d2) {
        best.d2 = d2;
        best.index = s;
      }
    }
  }

  const best = { d2: Infinity, index: 0 };

  function surfaceAt(x, z, hint, out) {
    best.d2 = Infinity;
    best.index = 0;
    // primeiro procura perto do ultimo indice conhecido (hint)
    if (hint >= 0) search(x, z, hint, window, best);
    // se nao tem hint ou caiu fora do asfalto, procura na pista toda pra nao pegar o trecho errado
    if (hint < 0 || best.d2 > half * half) search(x, z, 0, count >> 1, best);

    // projeta no segmento pra achar o s e o lado
    const i = best.index;
    const n = (i + 1) % count;
    const dx = px[n] - px[i], dz = pz[n] - pz[i];
    const len2 = dx * dx + dz * dz;
    let t = len2 > 0 ? ((x - px[i]) * dx + (z - pz[i]) * dz) / len2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const segEnd = n === 0 ? length : dist[n];
    // a esquerda de (dx, dz) e (dz, -dx)
    const side = (x - px[i]) * dz - (z - pz[i]) * dx >= 0 ? 1 : -1;

    const len = Math.sqrt(len2) || 1;

    out.index = i;
    out.lx = dz / len;
    out.lz = -dx / len;
    out.lateral = Math.sqrt(best.d2);
    out.offset = side * out.lateral;
    out.s = dist[i] + (segEnd - dist[i]) * t;
    if (out.s >= length) out.s -= length;
    out.onAsphalt = out.lateral <= half;

    return out;
  }

  return { surfaceAt };
}
