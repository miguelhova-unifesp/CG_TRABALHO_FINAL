// Pontuacao da corrida, um placar por kart (a UI mostra o do jogador). Regras (docs/SCORING.md):
//  - DRIFT: enquanto derrapa acumula `driftRate * |deriva| * velocidade * DT`. Ao terminar o drift o total
//    vira pontos. Se terminou COM miniturbo (boost disparado) e sem bater, os pontos valem x combo e o
//    combo sobe 1 (ate maxCombo); terminou de outro jeito (frenou, saiu do asfalto, soltou sem carga):
//    vale x1 e o combo nao muda.
//  - BATIDA (rail ou kart): zera o combo e o drift em andamento e custa pontos (com cooldown).
//  - FORA DO ASFALTO: custa pontos por segundo.
//  - No FIM: pontos pela posicao final + bonus da volta mais rapida da corrida.
// So le o estado fisico (regra 3). Sem alocar por passo (so ao gerar um evento).
import { DT, SCORE } from '../config/tuning.js';

/**
 * @typedef {object} Score
 * @property {number} driftPoints pontos de drift ja somados (inteiro)
 * @property {number} pending pontos do drift em andamento (ainda nao somados)
 * @property {number} combo multiplicador atual (1..maxCombo)
 * @property {number} bestCombo maior combo da corrida
 * @property {number} drifts drifts concluidos que viraram pontos
 * @property {number} turbos drifts concluidos com miniturbo
 * @property {number} wallHits batidas no rail que custaram pontos
 * @property {number} kartHits batidas em kart que custaram pontos
 * @property {number} collisionPenalty pontos perdidos em batidas
 * @property {number} offTrackTime segundos fora do asfalto
 * @property {number} offTrackPenalty pontos perdidos fora do asfalto (real)
 * @property {number} cooldown s restantes ate a proxima batida poder custar pontos
 * @property {Array<{ type: string, points: number, multiplier?: number, level?: number, well?: boolean, kind?: string }>} events
 *   eventos do ultimo update(): { type: 'drift', points, multiplier, level, well } (popup "+120 DRIFT x3"),
 *   { type: 'penalty', kind: 'wall' | 'kart', points }, { type: 'combo-lost' }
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
 * Um passo de pontuacao, depois da fisica e das colisoes do mesmo passo.
 * @param {Score} sc
 * @param {import('../physics/kartState.js').KartState} state so leitura
 */
export function updateScore(sc, state) {
  sc.events.length = 0;
  if (sc.cooldown > 0) sc.cooldown -= DT;

  // Batida: zera combo e drift em andamento; a multa respeita o cooldown (uma raspada = uma multa)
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
    // deriva = angulo entre o nariz e a velocidade (escalares, sem alocar)
    const sinH = Math.sin(state.heading);
    const cosH = Math.cos(state.heading);
    const vF = state.velocity.x * sinH + state.velocity.z * cosH;
    const vL = state.velocity.x * cosH - state.velocity.z * sinH;
    if (vF > 0) sc.pending += SCORE.driftRate * Math.abs(Math.atan2(vL, vF)) * Math.hypot(vF, vL) * DT;
  } else if (!state.driftEnded) {
    sc.pending = 0; // o drift acabou sem passar pelo fim normal (respawn): perde o que faltava somar
  }

  if (state.driftEnded) {
    const base = sc.pending;
    sc.pending = 0;
    if (base >= SCORE.minDriftPoints) {
      const well = state.boostStarted > 0; // terminou com miniturbo (e a batida ja zerou o pending antes)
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
 * Detalhamento final de um kart.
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

/** Pontuacao ao vivo (HUD): drift ja somado menos as multas; posicao e bonus so entram no fim. */
export function liveScore(sc) {
  return Math.max(0, sc.driftPoints - sc.collisionPenalty - Math.round(sc.offTrackPenalty));
}
