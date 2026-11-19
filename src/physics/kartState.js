// Estado fisico de um kart. E a unica coisa que a animacao, a camera e (no futuro) o HUD leem.
import { Vector3 } from 'three';

/**
 Tipos de kart: chaves de KART_TYPES (config/tuning.js).
 @typedef {'sport' | 'sedan' | 'gol' | 'ford'} KartTypeName
 */

/**
 Entrada de controle
 @typedef {object} KartInput
 @property {number} throttle [0, 1]
 @property {number} brake [0, 1] - freio andando para frente, re quase parado
 @property {number} steer [-1, 1] - +1 = direita
 @property {boolean} drift botao de drift segurado (Espaco)
 */

/**
 Convencoes: frente = +Z local, +X local = esquerda, Y para cima.
 heading = rotacao em +Y (rad, positivo vira a esquerda), sem wrap.
 @typedef {object} KartState
 @property {KartTypeName} type chave de KART_TYPES
 @property {Vector3} position centro do kart no chao (m)
 @property {Vector3} prevPosition posicao no passo anterior (interpolacao)
 @property {number} heading (rad)
 @property {number} prevHeading (rad)
 @property {Vector3} velocity velocidade no mundo (m/s), y sempre 0
 @property {number} forwardSpeed velocidade ao longo da frente (m/s), negativa em re
 @property {number} steerAngle angulo das rodas dianteiras (rad, + = esquerda, convencao de yaw)
 @property {number} prevSteerAngle (rad)
 @property {boolean} onAsphalt
 @property {number} trackIndex segmento da pista mais proximo (-1 = desconhecido)
 @property {boolean} drifting em drift agora
 @property {number} driftDir lado do drift travado na entrada: +1 = direita, -1 = esquerda, 0 = sem drift
 @property {number} driftTime ha quanto tempo o drift atual dura (s) - base para o miniturbo
 @property {number} driftAmount [0, 1] quanto da aderencia de drift esta aplicada (rampa entrada/saida)
 @property {boolean} driftLatch o botao atual ja gerou um drift: precisa soltar para o proximo
 @property {boolean} hitWall bateu no guard rail NESTE passo (velocidade normal >= COLLISION.minImpactSpeed)
 @property {boolean} hitKart bateu em outro kart NESTE passo (idem)
 @property {number} impactSpeed maior velocidade normal de impacto neste passo (m/s, 0 = sem batida)
 @property {number} miniturboCharge carga acumulada no drift atual (rad*m)
 @property {number} miniturboLevel 0..3, nivel da carga (limiares em MINITURBO.thresholds)
 @property {number} boostLevel 0..3, nivel do boost em andamento (0 = sem boost)
 @property {number} boostTime tempo restante do boost (s)
 @property {number} boostStarted NESTE passo: nivel do boost que acabou de disparar (0 = nenhum)
 @property {boolean} driftEnded NESTE passo: um drift terminou (com ou sem boost)
 */

/** @returns {KartInput} */
export function createKartInput() {
  return { throttle: 0, brake: 0, steer: 0, drift: false };
}

/**
 * @param {{ type: KartTypeName, x: number, z: number, heading: number }} pose
 * @returns {KartState}
 */
export function createKartState({ type, x, z, heading }) {
  const state = {
    type,
    position: new Vector3(),
    prevPosition: new Vector3(),
    heading: 0,
    prevHeading: 0,
    velocity: new Vector3(),
    forwardSpeed: 0,
    steerAngle: 0,
    prevSteerAngle: 0,
    onAsphalt: true,
    trackIndex: -1,
    drifting: false,
    driftDir: 0,
    driftTime: 0,
    driftAmount: 0,
    driftLatch: false,
    hitWall: false,
    hitKart: false,
    impactSpeed: 0,
    miniturboCharge: 0,
    miniturboLevel: 0,
    boostLevel: 0,
    boostTime: 0,
    boostStarted: 0,
    driftEnded: false,
  };
  resetKartState(state, x, z, heading);
  return state;
}

/** Coloca o kart parado numa pose (largada ou reset). */
export function resetKartState(state, x, z, heading) {
  state.position.set(x, 0, z);
  state.prevPosition.copy(state.position);
  state.heading = heading;
  state.prevHeading = heading;
  state.velocity.set(0, 0, 0);
  state.forwardSpeed = 0;
  state.steerAngle = 0;
  state.prevSteerAngle = 0;
  state.onAsphalt = true;
  state.trackIndex = -1;
  state.drifting = false;
  state.driftDir = 0;
  state.driftTime = 0;
  state.driftAmount = 0;
  state.driftLatch = false;
  state.miniturboCharge = 0;
  state.miniturboLevel = 0;
  state.boostLevel = 0;
  state.boostTime = 0;
  clearStepEvents(state);
}

/** Guarda o estado atual como "anterior" antes de avancar um passo. */
export function savePrevious(state) {
  state.prevPosition.copy(state.position);
  state.prevHeading = state.heading;
  state.prevSteerAngle = state.steerAngle;
}

/** Batidas e eventos do drift/miniturbo valem so para o passo em que aconteceram. */
export function clearStepEvents(state) {
  state.hitWall = false;
  state.hitKart = false;
  state.impactSpeed = 0;
  state.boostStarted = 0;
  state.driftEnded = false;
}
