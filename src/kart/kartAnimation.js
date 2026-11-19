// Animacao procedural do kart. So LE o estado fisico (regra 3); o que acumula fica em model.anim.

import { MathUtils, Vector3 } from 'three';
import { DT, KART_ANIM, STEERING } from '../config/tuning.js';
import { handPosition, shoulderPosition, steeringWheelSpin } from './kartRig.js';

const TWO_PI = Math.PI * 2;
const MIN_SLIP_SPEED = 0.5; // m/s - abaixo disso o angulo de deriva nao tem significado
const MAX_LONG_ACCEL = 40; // m/s^2 - limite da aceleracao medida (um respawn "teletransporta" a velocidade)

// Temporarios reutilizados (sem alocar por frame)
const _up = new Vector3(0, 1, 0);
const _dir = new Vector3();
const _shoulder = { x: 0, y: 0, z: 0 };
const _hand = { x: 0, y: 0, z: 0 };

/**
 Angulo visual das rodas da frente. Fora do drift = esterco fisico. No drift as rodas apontam para
 onde o kart esta indo (contra-esterco): o angulo de deriva entre o nariz e a velocidade, misturado
 por driftAmount (mesma rampa da aderencia) e limitado ao esterco maximo (o pneu nao entra na carcaca).
 Convencao de yaw: + = esquerda. Drift para a direita -> velocidade a esquerda do nariz -> + .
 @param {number} steer esterco fisico interpolado (rad)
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

  // Velocidade na base do kart (escalares, sem alocar): frente = (sin h, cos h), esquerda = (cos h, -sin h)
  const sinH = Math.sin(heading);
  const cosH = Math.cos(heading);
  const vF = state.velocity.x * sinH + state.velocity.z * cosH;
  const vL = state.velocity.x * cosH - state.velocity.z * sinH;
  const drift = state.driftAmount;

  const physicalSteer = MathUtils.lerp(state.prevSteerAngle, state.steerAngle, alpha);
  const steer = visualSteerAngle(physicalSteer, vF, vL, drift);
  nodes.steerFL.rotation.y = steer;
  nodes.steerFR.rotation.y = steer;

  // Giro (lembrete: rotacao positiva em X leva o topo da roda para +Z = rolar para frente).
  // Frente: rola com a velocidade na direcao em que a roda aponta (no drift ela aponta para a
  // velocidade, entao rola com quase todo |v|). Tras: rola com vF e, no drift, patina um pouco mais.
  // Fora do drift (vL ~ 0, sem patinar) as duas dao forwardSpeed, como antes.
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
 * Gira o volante em `spin` e leva cada braco do ombro ate a mao no aro. Tambem e usada ao criar o modelo
 * (pose inicial com o volante reto): os bracos sao cilindros de comprimento 1 e, sem isto, apareceriam como
 * hastes verticais em quem nunca passa pela animacao (o preview do menu).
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
 * Chassi (roll/pitch), volante, bracos e cabeca. So le o estado; o que acumula (filtros) fica em model.anim.
 * - roll: rola para FORA da curva com a aceleracao lateral = velocidade x taxa de guinada (+ = curva a esquerda);
 * - pitch: a frente mergulha na frenagem e levanta na aceleracao (aceleracao longitudinal medida entre frames);
 * - volante: gira com o esterco VISUAL das rodas da frente (no drift ele faz o contra-esterco, como o piloto);
 * - bracos: do ombro ate a mao no aro, seguindo o giro do volante;
 * - cabeca: gira para onde o kart REALMENTE vai (deriva) e antecipa a curva (esterco).
 */
function animateBody(model, state, vF, vL, steer, frameTime) {
  const { nodes, anim } = model;
  if (!nodes.chassis || !model.rig) return; // modelos minimos (testes) sem as pecas novas
  const A = KART_ANIM;

  // aceleracoes
  const speed = Math.hypot(state.velocity.x, state.velocity.z);
  const yawRate = (state.heading - state.prevHeading) / DT; // rad/s (o passo da fisica e fixo)
  const rollTarget = MathUtils.clamp(A.rollGain * speed * yawRate, -A.rollMax, A.rollMax);
  if (frameTime > 1 / 240) {
    const aMeasured = MathUtils.clamp((state.forwardSpeed - anim.prevForward) / frameTime, -MAX_LONG_ACCEL, MAX_LONG_ACCEL);
    anim.aLong += (aMeasured - anim.aLong) * (1 - Math.exp(-A.accelSmoothing * frameTime));
  }
  anim.prevForward = state.forwardSpeed;
  const pitchTarget = MathUtils.clamp(-A.pitchGain * anim.aLong, -A.pitchMax, A.pitchMax);

  const k = 1 - Math.exp(-A.bodySmoothing * frameTime); // frameTime = 0 (pausa) congela
  anim.roll += (rollTarget - anim.roll) * k;
  anim.pitch += (pitchTarget - anim.pitch) * k;
  nodes.chassis.rotation.set(anim.pitch, 0, anim.roll);

  // volante e bracos
  poseSteering(model, steeringWheelSpin(steer, A.steeringRatio));

  // cabeca: deriva (para onde o kart vai) + esterco visual (antecipa a curva)
  const slip = vF > MIN_SLIP_SPEED ? Math.atan2(vL, vF) : 0;
  const headTarget = MathUtils.clamp(A.headSlipGain * slip + A.headSteerGain * steer, -A.headMax, A.headMax);
  anim.headYaw += (headTarget - anim.headYaw) * (1 - Math.exp(-A.headSmoothing * frameTime));
  nodes.head.rotation.y = anim.headYaw;
}
