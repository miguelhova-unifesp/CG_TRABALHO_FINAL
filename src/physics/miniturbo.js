// Miniturbo: carga durante o drift e boost ao soltar. So mexe em campos do KartState e nao aloca.
// A carga NAO realimenta a dinamica do drift (so e lida ao soltar), entao a sensacao do drift e a
// mesma de antes; o boost entra como empurrao extra no longitudinal (kartPhysics.js).
import { DT, KART_TYPES, MINITURBO } from '../config/tuning.js';

/**
 * Soma a carga deste passo: |deriva| * velocidade * DT. A deriva e o angulo entre o nariz e a
 * velocidade, entao drift mais de lado e mais rapido carrega mais (curva fechada = turbo mais rapido).
 * @param {import('./kartState.js').KartState} state
 * @param {number} vF velocidade ao longo do nariz (m/s)
 * @param {number} vL velocidade para a esquerda (m/s)
 */
export function chargeMiniturbo(state, vF, vL) {
  if (vF <= 0) return;
  const rate = KART_TYPES[state.type].drift.chargeRate; // cada tipo carrega o turbo num ritmo
  state.miniturboCharge += Math.abs(Math.atan2(vL, vF)) * Math.hypot(vF, vL) * DT * rate;
  let level = 0;
  for (let k = 0; k < MINITURBO.thresholds.length; k++) {
    if (state.miniturboCharge >= MINITURBO.thresholds[k]) level = k + 1;
  }
  state.miniturboLevel = level;
}

/**
 * O drift acabou neste passo. `released` = o jogador soltou o botao (nao frenou, nao saiu do asfalto):
 * se a carga chegou a algum nivel, dispara o boost. Em qualquer caso zera a carga.
 * @param {import('./kartState.js').KartState} state
 * @param {boolean} released
 */
export function endMiniturbo(state, released) {
  state.driftEnded = true;
  const level = state.miniturboLevel;
  if (released && level > 0) {
    // boost mais forte nao e trocado por um mais fraco que chegou durante ele
    if (state.boostTime <= 0 || level >= state.boostLevel) {
      state.boostLevel = level;
      state.boostTime = MINITURBO.duration[level - 1];
    }
    state.boostStarted = level;
  }
  state.miniturboCharge = 0;
  state.miniturboLevel = 0;
}

/** Batida (rail ou kart): perde a carga. O boost em andamento continua. */
export function cancelMiniturbo(state) {
  state.miniturboCharge = 0;
  state.miniturboLevel = 0;
}

/** Fim do passo: o boost vai acabando. */
export function tickBoost(state) {
  if (state.boostTime > 0) {
    state.boostTime = Math.max(0, state.boostTime - DT);
    if (state.boostTime === 0) state.boostLevel = 0;
  }
}
