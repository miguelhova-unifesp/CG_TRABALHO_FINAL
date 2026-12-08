// Miniturbo: vai carregando durante o drift e solta o boost quando o jogador larga o botao.
// A carga nao interfere no drift em si, so e usada na hora de soltar.
// O boost e aplicado no kartPhysics como uma aceleracao extra.
import { DT, KART_TYPES, MINITURBO } from '../config/tuning.js';

/**
 * Carga do passo = |deriva| * velocidade * DT, onde deriva e o angulo entre a frente e a velocidade.
 * Quanto mais de lado e mais rapido, mais carrega.
 * @param {import('./kartState.js').KartState} state
 * @param {number} vF velocidade ao longo do nariz (m/s)
 * @param {number} vL velocidade para a esquerda (m/s)
 */
export function chargeMiniturbo(state, vF, vL) {
  if (vF <= 0) return;
  const rate = KART_TYPES[state.type].drift.chargeRate; // muda por tipo de kart
  state.miniturboCharge += Math.abs(Math.atan2(vL, vF)) * Math.hypot(vF, vL) * DT * rate;
  let level = 0;
  for (let k = 0; k < MINITURBO.thresholds.length; k++) {
    if (state.miniturboCharge >= MINITURBO.thresholds[k]) level = k + 1;
  }
  state.miniturboLevel = level;
}

/**
 * Chamado quando o drift termina. Se `released` (soltou o botao, sem frear nem sair da pista)
 * e tinha carga, dispara o boost. A carga zera de qualquer jeito.
 * @param {import('./kartState.js').KartState} state
 * @param {boolean} released
 */
export function endMiniturbo(state, released) {
  state.driftEnded = true;
  const level = state.miniturboLevel;
  if (released && level > 0) {
    // nao deixa um boost fraco substituir um mais forte que ainda ta rolando
    if (state.boostTime <= 0 || level >= state.boostLevel) {
      state.boostLevel = level;
      state.boostTime = MINITURBO.duration[level - 1];
    }
    state.boostStarted = level;
  }
  state.miniturboCharge = 0;
  state.miniturboLevel = 0;
}

// bateu: perde a carga, mas se ja tinha boost ele continua
export function cancelMiniturbo(state) {
  state.miniturboCharge = 0;
  state.miniturboLevel = 0;
}

// desconta o tempo do boost (fim do passo)
export function tickBoost(state) {
  if (state.boostTime > 0) {
    state.boostTime = Math.max(0, state.boostTime - DT);
    if (state.boostTime === 0) state.boostLevel = 0;
  }
}
