// Respawn: a MESMA regra para o jogador e para a IA (regra 4: a IA nunca mexe na posicao; se ficar
// presa, quem a recoloca e esta regra, igual faria com o jogador). Tempos em passos de DT (regra 1).
//
// Progresso "ja alcancado": o indice do ultimo ponto de respawn passado andando para frente. Avancos
// maiores que RESPAWN.maxSkip pontos de uma vez (atalho, ou ser empurrado longe) nao contam, e andar
// para tras nao faz o indice voltar.
import { DT, RESPAWN } from '../config/tuning.js';
import { resetKartState } from '../physics/kartState.js';

/**
 * Estado de respawn de um kart (fora da fisica: e regra de corrida).
 * @typedef {object} RespawnRecord
 * @property {number} respawnIndex ultimo ponto de respawn alcancado
 * @property {number} s arco atual na pista (m)
 * @property {number} offset distancia com sinal ate a linha central (m)
 * @property {number} offTrackTime fora do asfalto seguido (s)
 * @property {number} stuckTime tentando andar sem sair do lugar (s)
 * @property {number} wrongWayTime andando para tras ao longo da pista (s)
 * @property {boolean} requested pedido manual (tecla R) para o proximo passo
 * @property {'' | 'manual' | 'offtrack' | 'stuck' | 'wrongway'} respawned motivo, so no passo do respawn
 * @property {number} count quantos respawns na corrida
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

/** Indice do ponto de respawn em s ou logo atras dele. */
export function respawnIndexAt(layout, s) {
  const n = layout.respawns.count;
  return Math.min(n - 1, Math.floor((s / layout.length) * n));
}

/**
 * Comeca (ou recomeca) o registro na posicao s (ex.: vaga do grid).
 * @param {RespawnRecord} rec
 * @param {import('../track/trackLayout.js').TrackLayout} layout
 * @param {number} s
 */
export function resetRespawnRecord(rec, layout, s) {
  Object.assign(rec, createRespawnRecord());
  rec.respawnIndex = respawnIndexAt(layout, s);
  rec.s = s;
}

/** Diferenca de arco b - a pelo caminho mais curto, em [-L/2, L/2). */
export function arcDelta(L, a, b) {
  let d = (b - a) % L;
  if (d >= L / 2) d -= L;
  else if (d < -L / 2) d += L;
  return d;
}

/**
 * Coloca o kart parado no ponto de respawn alcancado, alinhado com a pista. Se outro kart estiver
 * perto do ponto, desloca para um lado (ou o outro).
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
 * Um passo da regra de respawn, depois da fisica e das colisoes.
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

  // progresso: so avanca para frente e de pouco em pouco
  const n = layout.respawns.count;
  const k = respawnIndexAt(layout, info.s);
  const ahead = (k - rec.respawnIndex + n) % n;
  if (ahead >= 1 && ahead <= RESPAWN.maxSkip) rec.respawnIndex = k;

  rec.offTrackTime = info.onAsphalt ? 0 : rec.offTrackTime + DT;
  const speed = Math.hypot(state.velocity.x, state.velocity.z);
  const trying = input.throttle > 0 || input.brake > 0;
  rec.stuckTime = trying && speed < RESPAWN.stuckSpeed ? rec.stuckTime + DT : 0;
  rec.wrongWayTime = ds / DT < -RESPAWN.wrongWaySpeed ? rec.wrongWayTime + DT : 0;

  // meio passo de folga: n * DT somado em ponto flutuante fica um tiquinho abaixo de n / 60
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
