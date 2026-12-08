// Animacao do kart. So le o estado da fisica, nunca escreve. O que precisa acumular fica em model.anim.

import { MathUtils, Vector3 } from 'three';
import { DT, KART_ANIM, STEERING } from '../config/tuning.js';
import { handPosition, shoulderPosition, steeringWheelSpin } from './kartRig.js';

const TWO_PI = Math.PI * 2;
const MIN_SLIP_SPEED = 0.5; // m/s - mais devagar que isso o angulo de deriva fica sem sentido
const MAX_LONG_ACCEL = 40; // m/s^2 - limita a aceleracao medida (no respawn a velocidade pula de uma vez)

// reaproveitados entre frames
const _up = new Vector3(0, 1, 0);
const _dir = new Vector3();
const _shoulder = { x: 0, y: 0, z: 0 };
const _hand = { x: 0, y: 0, z: 0 };

/**
 Angulo que as rodas da frente mostram. Fora do drift e a direcao da fisica mesmo.
 No drift elas apontam pra onde o kart esta indo de verdade (contra-direcao), misturando pelo
 driftAmount. Limitamos na direcao maxima senao o pneu atravessa a carcaca.
 Yaw positivo = esquerda (drift pra direita da um valor positivo).
 @param {number} steer direcao fisica interpolada (rad)
 @param {number} vF velocidade ao longo do nariz (m/s)
 @param {number} vL velocidade para a esquerda (m/s)
 @param {number} driftAmount [0, 1]
 */
export function visualSteerAngle(steer, vF, vL, driftAmount) {
  if (driftAmount <= 0 || vF < MIN_SLIP_SPEED) return steer;
  const max = STEERING.maxSteer;
  const slip = MathUtils.clamp(Math.atan2(vL, vF), -max, max);
  return steer + (slip - steer) * driftAmount;
}

/**
 * @param {ReturnType<import('./kartModel.js').createKartModel>} model
 * @param {import('../physics/kartState.js').KartState} state
 * @param {number} alpha interpolacao entre o passo anterior e o atual [0, 1)
 * @param {number} frameTime duracao do frame de render (s)
 */
export function updateKartVisual(model, state, alpha, frameTime) {
  const { nodes, root, anim } = model;
  root.position.lerpVectors(state.prevPosition, state.position, alpha);
  const heading = MathUtils.lerp(state.prevHeading, state.heading, alpha);
  root.rotation.y = heading;

  // velocidade nos eixos do kart: frente = (sin h, cos h), esquerda = (cos h, -sin h)
  const sinH = Math.sin(heading);
  const cosH = Math.cos(heading);
  const vF = state.velocity.x * sinH + state.velocity.z * cosH;
  const vL = state.velocity.x * cosH - state.velocity.z * sinH;
  const drift = state.driftAmount;

  const physicalSteer = MathUtils.lerp(state.prevSteerAngle, state.steerAngle, alpha);
  const steer = visualSteerAngle(physicalSteer, vF, vL, drift);
  nodes.steerFL.rotation.y = steer;
  nodes.steerFR.rotation.y = steer;

  // giro das rodas (rotacao positiva em X = rolar pra frente).
  // as da frente rolam com a velocidade na direcao que apontam; as de tras rolam com vF e no drift
  // giram um pouco mais rapido, como se estivessem patinando. Fora do drift da tudo no mesmo.
  const frontSpeed = drift > 0 ? vF * Math.cos(steer) + vL * Math.sin(steer) : state.forwardSpeed;
  const rearSpeed = state.forwardSpeed * (1 + KART_ANIM.driftWheelspin * drift);
  anim.frontSpin = (anim.frontSpin + (frontSpeed / model.wheelRadius) * frameTime) % TWO_PI;
  anim.rearSpin = (anim.rearSpin + (rearSpeed / model.wheelRadius) * frameTime) % TWO_PI;
  nodes.wheelFL.rotation.x = anim.frontSpin;
  nodes.wheelFR.rotation.x = anim.frontSpin;
  nodes.wheelRL.rotation.x = anim.rearSpin;
  nodes.wheelRR.rotation.x = anim.rearSpin;

  animateBody(model, state, vF, vL, steer, frameTime);
}

/**
 * Gira o volante e posiciona os bracos do ombro ate o volante.
 * Tambem e chamada quando o modelo e criado, senao no preview do menu (que nao anima) os bracos
 * apareciam como palitos em pe.
 * @param {{ nodes: Record<string, import('three').Object3D>, rig: import('./kartRig.js').KartRig }} model
 * @param {number} spin rad
 */
export function poseSteering(model, spin) {
  const { nodes, rig } = model;
  nodes.steeringWheel.rotation.z = spin;
  for (const [side, arm] of [[1, nodes.armL], [-1, nodes.armR]]) {
    shoulderPosition(rig, side, _shoulder);
    handPosition(rig, side, spin, _hand);
    _dir.set(_hand.x - _shoulder.x, _hand.y - _shoulder.y, _hand.z - _shoulder.z);
    const length = _dir.length();
    arm.scale.y = length;
    arm.quaternion.setFromUnitVectors(_up, _dir.multiplyScalar(1 / length));
  }
}

/**
 * Anima chassi, volante, bracos e cabeca.
 * - roll: inclina pra fora da curva (aceleracao lateral = velocidade x taxa de giro)
 * - pitch: abaixa a frente freando e levanta acelerando
 * - volante: segue o angulo visual das rodas (no drift faz a contra-direcao)
 * - bracos: acompanham o volante
 * - cabeca: olha pra onde o kart esta indo e um pouco pro lado da curva
 */
function animateBody(model, state, vF, vL, steer, frameTime) {
  const { nodes, anim } = model;
  if (!nodes.chassis || !model.rig) return; // alguns testes usam um modelo sem essas pecas
  const A = KART_ANIM;

  // aceleracoes
  const speed = Math.hypot(state.velocity.x, state.velocity.z);
  const yawRate = (state.heading - state.prevHeading) / DT; // rad/s
  const rollTarget = MathUtils.clamp(A.rollGain * speed * yawRate, -A.rollMax, A.rollMax);
  if (frameTime > 1 / 240) {
    const aMeasured = MathUtils.clamp((state.forwardSpeed - anim.prevForward) / frameTime, -MAX_LONG_ACCEL, MAX_LONG_ACCEL);
    anim.aLong += (aMeasured - anim.aLong) * (1 - Math.exp(-A.accelSmoothing * frameTime));
  }
  anim.prevForward = state.forwardSpeed;
  const pitchTarget = MathUtils.clamp(-A.pitchGain * anim.aLong, -A.pitchMax, A.pitchMax);

  const k = 1 - Math.exp(-A.bodySmoothing * frameTime); // pausado (frameTime = 0) fica parado
  anim.roll += (rollTarget - anim.roll) * k;
  anim.pitch += (pitchTarget - anim.pitch) * k;
  nodes.chassis.rotation.set(anim.pitch, 0, anim.roll);

  // volante e bracos
  poseSteering(model, steeringWheelSpin(steer, A.steeringRatio));

  // cabeca: deriva + um pouco da direcao
  const slip = vF > MIN_SLIP_SPEED ? Math.atan2(vL, vF) : 0;
  const headTarget = MathUtils.clamp(A.headSlipGain * slip + A.headSteerGain * steer, -A.headMax, A.headMax);
  anim.headYaw += (headTarget - anim.headYaw) * (1 - Math.exp(-A.headSmoothing * frameTime));
  nodes.head.rotation.y = anim.headYaw;
}
