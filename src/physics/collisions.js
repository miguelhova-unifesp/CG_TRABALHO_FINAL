// Colisoes no plano XZ, sem engine (regra 2) e sem alocar (so escalares e um objeto reutilizado).
// Cada kart e uma capsula: 2 circulos de raio collisionRadius em centro +- collisionHalfSpan * frente.
//
// Guard rail: a consulta da pista da a distancia com sinal ate a linha central (offset) e a normal do
// segmento (vetor esquerda); se um dos circulos passar da face do rail, o kart volta para dentro e a
// velocidade normal e refletida com restituicao; a tangencial perde atrito proporcional ao impulso.
// Kart x kart: o par de circulos mais sobreposto define a normal; separacao meio a meio (massas
// iguais) e impulso com restituicao. Ordem fixa dos pares = deterministico (regra 6).
import { COLLISION, KART_TYPES, TRACK_GEN } from '../config/tuning.js';
import { cancelMiniturbo } from './miniturbo.js';

const _probe = { onAsphalt: true, index: 0, lateral: 0, offset: 0, s: 0, lx: 0, lz: 0 };

/** Atualiza forwardSpeed depois de mexer na velocidade no mundo. */
function syncForwardSpeed(state) {
  state.forwardSpeed = state.velocity.x * Math.sin(state.heading) + state.velocity.z * Math.cos(state.heading);
}

/**
 * Guard rails (e paredes do tunel, que ficam atras deles). Chamado no fim de stepKart.
 * @param {import('./kartState.js').KartState} state modificado no lugar
 * @param {{ surfaceAt: Function }} track
 * @returns {boolean} encostou no rail neste passo
 */
export function collideWithRails(state, track) {
  const kart = KART_TYPES[state.type];
  const r = kart.collisionRadius;
  const fx = Math.sin(state.heading) * kart.collisionHalfSpan;
  const fz = Math.cos(state.heading) * kart.collisionHalfSpan;
  let pen = 0;
  let nx = 0;
  let nz = 0;
  for (let k = 0; k < 2; k++) {
    const sign = k === 0 ? 1 : -1; // circulo da frente, depois o de tras
    _probe.lx = 0; // consultas falsas (testes) nao preenchem a normal: sem colisao
    _probe.lz = 0;
    _probe.offset = 0;
    track.surfaceAt(state.position.x + fx * sign, state.position.z + fz * sign, state.trackIndex, _probe);
    const p = Math.abs(_probe.offset) + r - TRACK_GEN.railOffset;
    if (p > pen && (_probe.lx !== 0 || _probe.lz !== 0)) {
      pen = p;
      // normal apontando para dentro da pista (para longe do rail)
      const side = _probe.offset > 0 ? -1 : 1;
      nx = _probe.lx * side;
      nz = _probe.lz * side;
    }
  }
  if (pen <= 0) return false;

  state.position.x += nx * pen;
  state.position.z += nz * pen;

  const v = state.velocity;
  const vn = v.x * nx + v.z * nz;
  if (vn < 0) {
    // reflete a componente normal com restituicao...
    const impulse = -(1 + COLLISION.wallRestitution) * vn;
    v.x += nx * impulse;
    v.z += nz * impulse;
    // ...e o atrito tira da tangencial ate mu * impulso (nunca inverte o sentido)
    const vn2 = v.x * nx + v.z * nz;
    const tx = v.x - nx * vn2;
    const tz = v.z - nz * vn2;
    const vt = Math.hypot(tx, tz);
    if (vt > 0) {
      const k = Math.max(0, vt - COLLISION.wallFriction * impulse) / vt;
      v.x = nx * vn2 + tx * k;
      v.z = nz * vn2 + tz * k;
    }
    if (-vn >= COLLISION.minImpactSpeed) {
      state.hitWall = true;
      state.impactSpeed = Math.max(state.impactSpeed, -vn);
      cancelMiniturbo(state);
    }
  }
  syncForwardSpeed(state);
  return true;
}

/**
 * Kart x kart para todos os pares (i < j). Chamar depois de stepKart de todos os karts.
 * @param {import('./kartState.js').KartState[]} states modificados no lugar
 */
export function collideKarts(states) {
  for (let i = 0; i < states.length; i++) {
    for (let j = i + 1; j < states.length; j++) collidePair(states[i], states[j]);
  }
}

function collidePair(a, b) {
  const ka = KART_TYPES[a.type];
  const kb = KART_TYPES[b.type];
  const minDist = ka.collisionRadius + kb.collisionRadius;
  // corte rapido: centros longe demais
  const reach = minDist + ka.collisionHalfSpan + kb.collisionHalfSpan;
  const cx = b.position.x - a.position.x;
  const cz = b.position.z - a.position.z;
  if (cx * cx + cz * cz >= reach * reach) return;

  const afx = Math.sin(a.heading) * ka.collisionHalfSpan, afz = Math.cos(a.heading) * ka.collisionHalfSpan;
  const bfx = Math.sin(b.heading) * kb.collisionHalfSpan, bfz = Math.cos(b.heading) * kb.collisionHalfSpan;
  let best = Infinity;
  let dx = 0;
  let dz = 0;
  for (let p = 0; p < 2; p++) {
    const sa = p === 0 ? 1 : -1;
    for (let q = 0; q < 2; q++) {
      const sb = q === 0 ? 1 : -1;
      const x = cx + bfx * sb - afx * sa;
      const z = cz + bfz * sb - afz * sa;
      const d2 = x * x + z * z;
      if (d2 < best) {
        best = d2;
        dx = x;
        dz = z;
      }
    }
  }
  if (best >= minDist * minDist) return;

  let d = Math.sqrt(best);
  let nx, nz;
  if (d > 1e-9) {
    nx = dx / d;
    nz = dz / d;
  } else {
    // exatamente sobrepostos: separa pela esquerda de a (deterministico)
    nx = Math.cos(a.heading);
    nz = -Math.sin(a.heading);
    d = 0;
  }
  const half = (minDist - d) / 2;
  a.position.x -= nx * half;
  a.position.z -= nz * half;
  b.position.x += nx * half;
  b.position.z += nz * half;

  // velocidade relativa ao longo da normal (de a para b); < 0 = se aproximando
  const vrel = (b.velocity.x - a.velocity.x) * nx + (b.velocity.z - a.velocity.z) * nz;
  if (vrel < 0) {
    const j = (-(1 + COLLISION.kartRestitution) * vrel) / 2;
    a.velocity.x -= nx * j;
    a.velocity.z -= nz * j;
    b.velocity.x += nx * j;
    b.velocity.z += nz * j;
    if (-vrel >= COLLISION.minImpactSpeed) {
      a.hitKart = b.hitKart = true;
      a.impactSpeed = Math.max(a.impactSpeed, -vrel);
      b.impactSpeed = Math.max(b.impactSpeed, -vrel);
      cancelMiniturbo(a);
      cancelMiniturbo(b);
    }
  }
  syncForwardSpeed(a);
  syncForwardSpeed(b);
}
