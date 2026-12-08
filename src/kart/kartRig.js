// Contas do volante e dos bracos do piloto (sem three, da pra testar direto).
// Tudo nas coordenadas do chassi (X = esquerda, Y = cima, Z = frente).
// O volante e um disco inclinado que gira no proprio eixo, com as maos na posicao "10 e 2".
import { KART_RIG } from '../config/tuning.js';
import { KART_SHAPES } from './kartShapes.js';

/**
 * @typedef {object} KartRig
 * @property {{ x: number, y: number, z: number }} hub centro do volante
 * @property {{ x: number, y: number, z: number }} shoulder ombro esquerdo (o direito e espelhado)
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
 * Onde fica a mao no volante.
 * @param {KartRig} rig
 * @param {1 | -1} side +1 = mao esquerda (+X), -1 = direita
 * @param {number} spin quanto o volante girou (rad)
 * @param {{ x: number, y: number, z: number }} out
 */
export function handPosition(rig, side, spin, out) {
  const lx = side * rig.rimRadius * Math.cos(rig.handAngle);
  const ly = rig.rimRadius * Math.sin(rig.handAngle);
  const c = Math.cos(spin);
  const s = Math.sin(spin);
  const sx = lx * c - ly * s; // gira no plano do volante
  const sy = lx * s + ly * c;
  out.x = rig.hub.x + sx;
  out.y = rig.hub.y + sy * Math.cos(rig.tilt); // aplica a inclinacao
  out.z = rig.hub.z + sy * Math.sin(rig.tilt);
  return out;
}

/**
 * Posicao do ombro (esquerdo ou direito).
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
 * Converte o angulo das rodas no giro do volante. Virar pra esquerda gira o volante no sentido
 * anti-horario visto pelo piloto (que e o negativo do eixo Z do volante).
 * @param {number} visualSteer rad
 * @param {number} ratio KART_ANIM.steeringRatio
 */
export function steeringWheelSpin(visualSteer, ratio) {
  return -visualSteer * ratio;
}
