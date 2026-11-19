// Consulta de superficie: dado (x, z), o kart esta no asfalto ou na grama? Onde ele esta ao longo da
// pista (arco s) e de que lado da linha central (offset com sinal)?
// Usado pela fisica, colisao com os rails, voltas e IA a cada passo - nao aloca nada.
import { TRACK_GEN } from '../config/tuning.js';

/**
 @typedef {object} SurfaceInfo
 @property {boolean} onAsphalt
 @property {number} index segmento mais proximo (amostra inicial)
 @property {number} lateral distancia ate a linha central (m)
 @property {number} offset distancia com sinal ate a linha central (m, + = esquerda de quem anda no sentido da corrida)
 @property {number} s posicao ao longo da linha central (comprimento de arco desde s = 0, em [0, length))
 @property {number} lx vetor "esquerda" (unitario) do segmento mais proximo, x - normal do guard rail
 @property {number} lz idem, z
 */

/**
 @param {import('./trackGeometry.js').TrackSamples} samples
 @returns {{ surfaceAt: (x: number, z: number, hint: number, out: SurfaceInfo) => SurfaceInfo }}
 */

export function createTrackQuery(samples) {
  const { count, px, pz, dist, length } = samples;
  const half = samples.width / 2;
  const window = TRACK_GEN.surfaceSearchWindow;

  // Distancia^2 de (x, z) ao segmento s -> s+1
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
    
    if (hint >= 0) search(x, z, hint, window, best);
    // Sem hint, ou fora do asfalto pela busca local: busca completa (evita minimo local errado)
    
    if (hint < 0 || best.d2 > half * half) search(x, z, 0, count >> 1, best);
    
    // Projecao no segmento escolhido: arco s e lado (produto vetorial com a direcao do segmento)
    const i = best.index;
    const n = (i + 1) % count;
    const dx = px[n] - px[i], dz = pz[n] - pz[i];
    const len2 = dx * dx + dz * dz;
    let t = len2 > 0 ? ((x - px[i]) * dx + (z - pz[i]) * dz) / len2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const segEnd = n === 0 ? length : dist[n];
    // esquerda da direcao (dx, dz) = (dz, -dx)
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
