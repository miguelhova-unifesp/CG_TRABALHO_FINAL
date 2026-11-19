// Geometria do volante e dos bracos do piloto: so a matematica (sem three, sem DOM), para a animacao e para os
// testes. Tudo no espaco do chassi (X = esquerda, Y = cima, Z = frente). O volante e um disco inclinado
// (`tilt`, topo para longe do piloto) que gira em torno do proprio eixo; as maos ficam no aro ("10 e 2").
import { KART_RIG } from '../config/tuning.js';
import { KART_SHAPES } from './kartShapes.js';

/**
 * @typedef {object} KartRig
 * @property {{ x: number, y: number, z: number }} hub centro do volante
 * @property {{ x: number, y: number, z: number }} shoulder ombro ESQUERDO (o direito e o espelho em x)
 * @property {number} tilt
 * @property {number} rimRadius
 * @property {number} handAngle
 */

/**
 * @param {import('../physics/kartState.js').KartTypeName} type
 * @returns {KartRig}
 */
export function createRig(type) {
  const s = KART_SHAPES[type];
  return {
    hub: { x: 0, y: s.hub.y, z: s.hub.z },
    shoulder: { x: KART_RIG.shoulderX, y: s.seat.y + KART_RIG.shoulderUp, z: s.seat.z },
    tilt: KART_RIG.tilt,
    rimRadius: KART_RIG.rimRadius,
    handAngle: KART_RIG.handAngle,
  };
}

/**
 * Posicao da mao no aro, no espaco do chassi.
 * @param {KartRig} rig
 * @param {1 | -1} side +1 = mao esquerda (+X), -1 = direita
 * @param {number} spin giro do volante (rad) em torno do eixo dele; positivo gira a favor do +Z local do volante
 * @param {{ x: number, y: number, z: number }} out
 */
export function handPosition(rig, side, spin, out) {
  const lx = side * rig.rimRadius * Math.cos(rig.handAngle);
  const ly = rig.rimRadius * Math.sin(rig.handAngle);
  const c = Math.cos(spin);
  const s = Math.sin(spin);
  const sx = lx * c - ly * s; // no plano do volante, depois do giro
  const sy = lx * s + ly * c;
  out.x = rig.hub.x + sx;
  out.y = rig.hub.y + sy * Math.cos(rig.tilt); // inclinacao em torno de X
  out.z = rig.hub.z + sy * Math.sin(rig.tilt);
  return out;
}

/**
 * Ombro do lado pedido.
 * @param {KartRig} rig
 * @param {1 | -1} side
 * @param {{ x: number, y: number, z: number }} out
 */
export function shoulderPosition(rig, side, out) {
  out.x = side * rig.shoulder.x;
  out.y = rig.shoulder.y;
  out.z = rig.shoulder.z;
  return out;
}

/**
 * Giro do volante (rad) para um angulo visual das rodas da frente (+ = esquerda, convencao de yaw). Virar a
 * esquerda gira o volante no sentido anti-horario VISTO PELO PILOTO, que e o sentido negativo do eixo +Z dele.
 * @param {number} visualSteer rad
 * @param {number} ratio KART_ANIM.steeringRatio
 */
export function steeringWheelSpin(visualSteer, ratio) {
  return -visualSteer * ratio;
}
