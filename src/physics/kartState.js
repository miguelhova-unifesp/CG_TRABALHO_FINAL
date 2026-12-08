// Estado fisico do kart. Animacao, camera e HUD leem daqui.
import { Vector3 } from 'three';

/**
 Tipos de kart (as chaves de KART_TYPES)
 @typedef {'sport' | 'sedan' | 'gol' | 'ford'} KartTypeName
 */

/**
 Input do kart, vem do teclado/controle ou da IA
 @typedef {object} KartInput
 @property {number} throttle [0, 1]
 @property {number} brake [0, 1] - freio andando para frente, re quase parado
 @property {number} steer [-1, 1] - +1 = direita
 @property {boolean} drift botao de drift segurado (Espaco)
 */

/**
 Frente = +Z local, +X local = esquerda, Y pra cima.
 heading = rotacao em Y (rad, positivo = esquerda). Nao e normalizado pra [-pi, pi].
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
 @property {number} driftTime duracao do drift atual (s)
 @property {number} driftAmount [0, 1] rampa de entrada/saida da aderencia do drift
 @property {boolean} driftLatch ja usou esse aperto do botao, tem que soltar pra fazer outro drift
 @property {boolean} hitWall bateu no rail neste passo (acima de COLLISION.minImpactSpeed)
 @property {boolean} hitKart bateu em outro kart neste passo
 @property {number} impactSpeed velocidade do impacto mais forte do passo (m/s, 0 = nao bateu)
 @property {number} miniturboCharge carga acumulada no drift atual (rad*m)
 @property {number} miniturboLevel 0..3, nivel da carga
 @property {number} boostLevel 0..3, nivel do boost atual (0 = nenhum)
 @property {number} boostTime tempo restante do boost (s)
 @property {number} boostStarted nivel do boost que disparou neste passo (0 = nenhum)
 @property {boolean} driftEnded algum drift terminou neste passo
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

// poe o kart parado numa posicao (largada/reset)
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

// guarda o estado atual como anterior (pra interpolar no render)
export function savePrevious(state) {
  state.prevPosition.copy(state.position);
  state.prevHeading = state.heading;
  state.prevSteerAngle = state.steerAngle;
}

// esses eventos so valem pro passo em que aconteceram
export function clearStepEvents(state) {
  state.hitWall = false;
  state.hitKart = false;
  state.impactSpeed = 0;
  state.boostStarted = 0;
  state.driftEnded = false;
}
