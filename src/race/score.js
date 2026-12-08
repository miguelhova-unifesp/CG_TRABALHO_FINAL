// Pontuacao (cada kart tem a sua, mas so a do jogador aparece). Detalhes em docs/SCORING.md:
//  - drift: durante o drift vai somando driftRate * |deriva| * velocidade * DT. Quando acaba vira ponto.
//    Se acabou com miniturbo e sem bater, multiplica pelo combo e o combo sobe; senao vale x1.
//  - batida: zera o combo e o drift atual e tira pontos.
//  - fora do asfalto: perde pontos por segundo.
//  - no final: pontos pela posicao e bonus pra volta mais rapida.
import { DT, SCORE } from '../config/tuning.js';

/**
 * @typedef {object} Score
 * @property {number} driftPoints pontos de drift ja somados (inteiro)
 * @property {number} pending pontos do drift atual (ainda nao somados)
 * @property {number} combo multiplicador atual (1..maxCombo)
 * @property {number} bestCombo maior combo da corrida
 * @property {number} drifts quantos drifts deram ponto
 * @property {number} turbos quantos drifts terminaram com miniturbo
 * @property {number} wallHits batidas no rail
 * @property {number} kartHits batidas em outro kart
 * @property {number} collisionPenalty pontos perdidos em batidas
 * @property {number} offTrackTime segundos fora do asfalto
 * @property {number} offTrackPenalty pontos perdidos fora do asfalto
 * @property {number} cooldown tempo ate a proxima batida poder tirar pontos (s)
 * @property {Array<{ type: string, points: number, multiplier?: number, level?: number, well?: boolean, kind?: string }>} events
 *   o que aconteceu no ultimo update() (usado pros popups tipo "+120 DRIFT x3")
 */

/** @returns {Score} */
export function createScore() {
  const sc = { events: [] };
  resetScore(sc);
  return sc;
}

export function resetScore(sc) {
  sc.driftPoints = 0;
  sc.pending = 0;
  sc.combo = 1;
  sc.bestCombo = 1;
  sc.drifts = 0;
  sc.turbos = 0;
  sc.wallHits = 0;
  sc.kartHits = 0;
  sc.collisionPenalty = 0;
  sc.offTrackTime = 0;
  sc.offTrackPenalty = 0;
  sc.cooldown = 0;
  sc.events.length = 0;
}

/**
 * Atualiza a pontuacao (roda depois da fisica).
 * @param {Score} sc
 * @param {import('../physics/kartState.js').KartState} state so leitura
 */
export function updateScore(sc, state) {
  sc.events.length = 0;
  if (sc.cooldown > 0) sc.cooldown -= DT;

  // batida: zera o combo e o drift. o cooldown evita multar varias vezes numa raspada so
  if (state.hitWall || state.hitKart) {
    if (sc.combo > 1 || sc.pending > 0) sc.events.push({ type: 'combo-lost', points: 0 });
    sc.combo = 1;
    sc.pending = 0;
    if (sc.cooldown <= 0) {
      const wall = state.hitWall;
      const points = wall ? SCORE.wallPenalty : SCORE.kartPenalty;
      sc.collisionPenalty += points;
      if (wall) sc.wallHits++;
      else sc.kartHits++;
      sc.events.push({ type: 'penalty', kind: wall ? 'wall' : 'kart', points: -points });
    }
    sc.cooldown = SCORE.collisionCooldown;
  }

  if (!state.onAsphalt) {
    sc.offTrackTime += DT;
    sc.offTrackPenalty += SCORE.offTrackPerSecond * DT;
  }

  if (state.drifting) {
    // deriva = angulo entre a frente e a velocidade
    const sinH = Math.sin(state.heading);
    const cosH = Math.cos(state.heading);
    const vF = state.velocity.x * sinH + state.velocity.z * cosH;
    const vL = state.velocity.x * cosH - state.velocity.z * sinH;
    if (vF > 0) sc.pending += SCORE.driftRate * Math.abs(Math.atan2(vL, vF)) * Math.hypot(vF, vL) * DT;
  } else if (!state.driftEnded) {
    sc.pending = 0; // drift acabou de um jeito estranho (respawn), perde os pontos
  }

  if (state.driftEnded) {
    const base = sc.pending;
    sc.pending = 0;
    if (base >= SCORE.minDriftPoints) {
      const well = state.boostStarted > 0; // terminou com miniturbo
      const multiplier = well ? sc.combo : 1;
      const points = Math.round(base * multiplier);
      sc.driftPoints += points;
      sc.drifts++;
      sc.events.push({ type: 'drift', points, multiplier, level: state.boostStarted, well });
      if (well) {
        sc.turbos++;
        sc.combo = Math.min(SCORE.maxCombo, sc.combo + 1);
        if (sc.combo > sc.bestCombo) sc.bestCombo = sc.combo;
      }
    }
  }
}

/**
 * Pontuacao final detalhada de um kart.
 * @param {Score} sc
 * @param {number} position posicao final (1..n)
 * @param {boolean} fastestLap fez a volta mais rapida da corrida
 */
export function finalizeScore(sc, position, fastestLap) {
  const positionPoints = SCORE.positionPoints[position - 1] ?? 0;
  const fastestLapBonus = fastestLap ? SCORE.fastestLapBonus : 0;
  const offTrackPenalty = Math.round(sc.offTrackPenalty);
  const penalties = sc.collisionPenalty + offTrackPenalty;
  return {
    position,
    positionPoints,
    fastestLapBonus,
    driftPoints: sc.driftPoints,
    drifts: sc.drifts,
    turbos: sc.turbos,
    bestCombo: sc.bestCombo,
    wallHits: sc.wallHits,
    kartHits: sc.kartHits,
    collisionPenalty: sc.collisionPenalty,
    offTrackTime: sc.offTrackTime,
    offTrackPenalty,
    penalties,
    total: Math.max(0, positionPoints + fastestLapBonus + sc.driftPoints - penalties),
  };
}

// pontuacao que aparece no HUD (posicao e bonus so entram no fim)
export function liveScore(sc) {
  return Math.max(0, sc.driftPoints - sc.collisionPenalty - Math.round(sc.offTrackPenalty));
}
