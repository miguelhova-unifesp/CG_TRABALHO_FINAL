// Respawn. Funciona igual pro jogador e pra IA (a IA nunca se teleporta sozinha, e sempre por aqui).
//
// O kart volta pro ultimo ponto de respawn que passou andando pra frente. Se pular muitos pontos de
// uma vez (atalho, empurrao) nao conta, e andar pra tras nao faz voltar o ponto.
import { DT, RESPAWN } from '../config/tuning.js';
import { resetKartState } from '../physics/kartState.js';

/**
 * Dados de respawn de um kart.
 * @typedef {object} RespawnRecord
 * @property {number} respawnIndex ultimo ponto de respawn alcancado
 * @property {number} s arco atual na pista (m)
 * @property {number} offset distancia com sinal ate a linha central (m)
 * @property {number} offTrackTime ha quanto tempo esta fora do asfalto (s)
 * @property {number} stuckTime ha quanto tempo esta preso (s)
 * @property {number} wrongWayTime ha quanto tempo esta na contramao (s)
 * @property {boolean} requested apertou R
 * @property {'' | 'manual' | 'offtrack' | 'stuck' | 'wrongway'} respawned motivo (so no passo em que aconteceu)
 * @property {number} count quantos respawns ja teve
 */

/** @returns {RespawnRecord} */
export function createRespawnRecord() {
  return {
    respawnIndex: 0,
    s: 0,
    offset: 0,
    offTrackTime: 0,
    stuckTime: 0,
    wrongWayTime: 0,
    requested: false,
    respawned: '',
    count: 0,
  };
}

// ponto de respawn em s ou logo antes
export function respawnIndexAt(layout, s) {
  const n = layout.respawns.count;
  return Math.min(n - 1, Math.floor((s / layout.length) * n));
}

/**
 * Comeca o registro na posicao s (ex.: no grid).
 * @param {RespawnRecord} rec
 * @param {import('../track/trackLayout.js').TrackLayout} layout
 * @param {number} s
 */
export function resetRespawnRecord(rec, layout, s) {
  Object.assign(rec, createRespawnRecord());
  rec.respawnIndex = respawnIndexAt(layout, s);
  rec.s = s;
}

// b - a pelo caminho mais curto na volta
export function arcDelta(L, a, b) {
  let d = (b - a) % L;
  if (d >= L / 2) d -= L;
  else if (d < -L / 2) d += L;
  return d;
}

/**
 * Coloca o kart parado no ponto de respawn, alinhado com a pista. Se tiver outro kart ali, joga
 * pro lado.
 * @param {import('../physics/kartState.js').KartState} state
 * @param {RespawnRecord} rec
 * @param {import('../track/trackLayout.js').TrackLayout} layout
 * @param {import('../physics/kartState.js').KartState[]} all todos os karts (inclui o proprio)
 */
export function respawnKart(state, rec, layout, all) {
  const r = layout.respawns;
  const k = rec.respawnIndex;
  const h = r.heading[k];
  // esquerda = (cos h, -sin h)
  const lx = Math.cos(h);
  const lz = -Math.sin(h);
  let lateral = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    lateral = attempt === 0 ? 0 : attempt === 1 ? RESPAWN.sideOffset : -RESPAWN.sideOffset;
    const x = r.x[k] + lx * lateral;
    const z = r.z[k] + lz * lateral;
    let free = true;
    for (const other of all) {
      if (other === state) continue;
      const dx = other.position.x - x;
      const dz = other.position.z - z;
      if (dx * dx + dz * dz < RESPAWN.clearRadius * RESPAWN.clearRadius) free = false;
    }
    if (free) break;
  }
  resetKartState(state, r.x[k] + lx * lateral, r.z[k] + lz * lateral, h);
  rec.s = r.s[k];
  rec.offset = lateral;
  rec.offTrackTime = rec.stuckTime = rec.wrongWayTime = 0;
  rec.requested = false;
  rec.count++;
}

/**
 * Checa se precisa de respawn (roda depois da fisica).
 * @param {RespawnRecord} rec
 * @param {import('../physics/kartState.js').KartState} state
 * @param {import('../physics/kartState.js').KartInput} input
 * @param {{ onAsphalt: boolean, s: number, offset: number }} info consulta da pista na posicao atual
 * @param {import('../track/trackLayout.js').TrackLayout} layout
 * @param {import('../physics/kartState.js').KartState[]} all
 * @returns {RespawnRecord['respawned']} motivo do respawn neste passo ('' = nenhum)
 */
export function updateRespawn(rec, state, input, info, layout, all) {
  const L = layout.length;
  const ds = arcDelta(L, rec.s, info.s);
  rec.s = info.s;
  rec.offset = info.offset;
  rec.respawned = '';

  // so avanca o ponto de respawn indo pra frente e aos poucos
  const n = layout.respawns.count;
  const k = respawnIndexAt(layout, info.s);
  const ahead = (k - rec.respawnIndex + n) % n;
  if (ahead >= 1 && ahead <= RESPAWN.maxSkip) rec.respawnIndex = k;

  rec.offTrackTime = info.onAsphalt ? 0 : rec.offTrackTime + DT;
  const speed = Math.hypot(state.velocity.x, state.velocity.z);
  const trying = input.throttle > 0 || input.brake > 0;
  rec.stuckTime = trying && speed < RESPAWN.stuckSpeed ? rec.stuckTime + DT : 0;
  rec.wrongWayTime = ds / DT < -RESPAWN.wrongWaySpeed ? rec.wrongWayTime + DT : 0;

  // meio passo de folga por causa de erro de ponto flutuante
  const reached = (t, limit) => t >= limit - DT / 2;
  let reason = '';
  if (rec.requested) reason = 'manual';
  else if (reached(rec.offTrackTime, RESPAWN.offTrackTime)) reason = 'offtrack';
  else if (reached(rec.stuckTime, RESPAWN.stuckTime)) reason = 'stuck';
  else if (reached(rec.wrongWayTime, RESPAWN.wrongWayTime)) reason = 'wrongway';
  if (reason) {
    respawnKart(state, rec, layout, all);
    rec.respawned = reason;
  }
  return reason;
}
