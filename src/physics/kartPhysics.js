// Fisica do kart (feita na mao, sem engine)
import { Vector3 } from 'three';
import { DRIFT, DT, KART_TYPES, MINITURBO, OFFROAD, PHYSICS, STEERING } from '../config/tuning.js';
import { collideWithRails } from './collisions.js';
import { clearStepEvents, savePrevious } from './kartState.js';
import { chargeMiniturbo, endMiniturbo, tickBoost } from './miniturbo.js';

// vetores reaproveitados pra nao alocar a cada passo
const _forward = new Vector3();
const _left = new Vector3();
const _surface = { onAsphalt: true, index: 0, lateral: 0, offset: 0, s: 0, lx: 0, lz: 0 };

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/*
 Estado do drift, roda no comeco do passo.
 Pra entrar: botao apertado (e nao usado ainda), virando o suficiente, rapido o suficiente,
 no asfalto e sem frear. O lado trava em driftDir.
 Sai se soltar o botao, frear, sair do asfalto ou ficar lento demais.
*/
function updateDrift(state, kart, input, steer, brake, vF, vL, offroad) {
  if (!input.drift) state.driftLatch = false;
  if (state.drifting) {
    if (!input.drift || brake > 0 || offroad || vF < DRIFT.exitSpeed) {
      // so ganha boost se saiu soltando o botao; os outros jeitos cancelam
      endMiniturbo(state, !input.drift && brake === 0 && !offroad && vF >= DRIFT.exitSpeed);
      state.drifting = false;
      state.driftDir = 0;
      state.driftTime = 0;
    }
  } else if (
    input.drift &&
    !state.driftLatch &&
    Math.abs(steer) >= DRIFT.minSteer &&
    vF >= DRIFT.minSpeed * kart.drift.minSpeedScale &&
    !offroad &&
    brake === 0
  ) {
    state.drifting = true;
    state.driftDir = steer > 0 ? 1 : -1;
    state.driftTime = 0;
    state.driftLatch = true;
  }
  if (state.drifting) {
    state.driftTime += DT;
    chargeMiniturbo(state, vF, vL);
    state.driftAmount = Math.min(1, state.driftAmount + DT / DRIFT.enterTime);
  } else {
    state.driftAmount = Math.max(0, state.driftAmount - DT / DRIFT.exitTime);
  }
}

/**
 * Avanca o kart um passo (DT).
 * @param {import('./kartState.js').KartState} state modificado no lugar
 * @param {import('./kartState.js').KartInput} input
 * @param {{ surfaceAt: Function }} track consulta de superficie (track/trackQuery.js)
 */
export function stepKart(state, input, track) {
  savePrevious(state);
  clearStepEvents(state);
  const kart = KART_TYPES[state.type];

  // eixos do kart no mundo
  const sinH = Math.sin(state.heading);
  const cosH = Math.cos(state.heading);
  _forward.set(sinH, 0, cosH);
  _left.set(cosH, 0, -sinH);
  let vF = state.velocity.dot(_forward);
  let vL = state.velocity.dot(_left);

  // grama = menos motor, menos aderencia e mais resistencia
  track.surfaceAt(state.position.x, state.position.z, state.trackIndex, _surface);
  state.trackIndex = _surface.index;
  state.onAsphalt = _surface.onAsphalt;
  const off = !_surface.onAsphalt;
  const steer = clamp(input.steer, -1, 1);
  const brakeIn = clamp(input.brake, 0, 1);
  updateDrift(state, kart, input, steer, brakeIn, vF, vL, off);
  const drift = state.driftAmount;

  const engineAccel = kart.engineAccel * (off ? OFFROAD.accelFactor : 1);
  // no drift a aderencia cai (com a rampa do driftAmount)
  const grip = kart.lateralGrip * (off ? OFFROAD.gripFactor : 1) * (1 + (DRIFT.gripFactor * kart.drift.gripScale - 1) * drift);
  const rolling = PHYSICS.rollingResistance + (off ? OFFROAD.extraDrag : 0);

  // longitudinal: motor (cai ate zero em maxSpeed), freio e re
  const throttle = clamp(input.throttle, 0, 1);
  const brake = brakeIn;
  let accel = 0;
  if (throttle > 0) {
    const ratio = vF > 0 ? vF / kart.maxSpeed : 0;
    accel += engineAccel * throttle * Math.max(0, 1 - ratio * ratio);
  }
  if (state.boostTime > 0) {
    // boost empurra mesmo sem acelerar, ate maxSpeed + speedBonus
    const k = state.boostLevel - 1;
    const cap = kart.maxSpeed + MINITURBO.speedBonus[k];
    const ratio = vF > 0 ? vF / cap : 0;
    accel += MINITURBO.boostAccel[k] * Math.max(0, 1 - ratio * ratio) * (off ? OFFROAD.accelFactor : 1);
  }
  if (brake > 0) {
    if (vF > PHYSICS.reverseThreshold) accel -= PHYSICS.brakeDecel * brake;
    else if (vF > -PHYSICS.reverseMaxSpeed) accel -= PHYSICS.reverseAccel * brake;
  }
  vF += accel * DT;

  // arrasto e rolagem so freiam, nao podem inverter o sentido
  const resist = (PHYSICS.dragCoef * vF * vF + rolling) * DT;
  if (vF > 0) vF = Math.max(0, vF - resist);
  else if (vF < 0) vF = Math.min(0, vF + resist);

  // aderencia lateral: decaimento exponencial da velocidade lateral
  const speedBefore = Math.hypot(vF, vL);
  vL *= Math.exp(-grip * DT);
  // no drift parte da velocidade perdida volta pra frente, pro kart nao frear tanto
  // (retention <= 1, entao nunca fica mais rapido que antes)
  if (drift > 0 && vF > 0) {
    const after = Math.hypot(vF, vL);
    const retention = Math.min(1, DRIFT.speedRetention * kart.drift.retentionScale);
    const target = after + (speedBefore - after) * retention * drift;
    vF = Math.sqrt(Math.max(0, target * target - vL * vL));
  }

  // monta a velocidade com a orientacao de agora. Como o heading gira logo abaixo, sobra
  // velocidade lateral pro proximo passo e o kart escorrega um pouco
  state.velocity.copy(_forward).multiplyScalar(vF).addScaledVector(_left, vL);
  state.position.addScaledVector(state.velocity, DT);
  state.forwardSpeed = vF;

  // direcao diminui com a velocidade e as rodas viram com velocidade limitada.
  // no drift o lado ta travado, a direcao so fecha (inner) ou abre (outer) a curva
  let target;
  if (state.drifting) {
    const into = steer * state.driftDir; // +1 pra dentro, -1 contra-direcao
    const angle = into >= 0
      ? DRIFT.steerNeutral + (DRIFT.steerInner - DRIFT.steerNeutral) * into
      : DRIFT.steerNeutral + (DRIFT.steerOuter - DRIFT.steerNeutral) * -into;
    target = -state.driftDir * angle * kart.drift.steerScale; // direita = yaw negativo
  } else {
    const s = Math.abs(vF) / STEERING.steerFalloffSpeed;
    target = -steer * (STEERING.maxSteer / (1 + s * s));
  }
  const maxDelta = STEERING.steerRate * DT;
  state.steerAngle += clamp(target - state.steerAngle, -maxDelta, maxDelta);

  // modelo de bicicleta: parado nao vira
  state.heading += ((vF * Math.tan(state.steerAngle)) / kart.wheelBase) * DT;

  collideWithRails(state, track);
  tickBoost(state);
}
