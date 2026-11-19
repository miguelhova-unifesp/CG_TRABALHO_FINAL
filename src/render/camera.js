// Cameras do jogador: 3a pessoa (perseguicao) e 1a pessoa (no capacete do piloto)
import { PerspectiveCamera, Vector3 } from 'three';
import { CAMERA, FIRST_PERSON } from '../config/tuning.js';
import { KART_SHAPES } from '../kart/kartShapes.js';

/** @param {number} aspect */
export function createChaseCamera(aspect) {
  const camera = new PerspectiveCamera(CAMERA.fov, aspect, 0.1, 1000);
  const desired = new Vector3();
  const lookAt = new Vector3();
  let snapped = false;

  /**
   * @param {Vector3} target posicao (interpolada) do kart
   * @param {number} heading (rad)
   * @param {number} frameTime (s)
   */
  function update(target, heading, frameTime) {
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    desired.set(target.x - fx * CAMERA.distance, target.y + CAMERA.height, target.z - fz * CAMERA.distance);
    if (snapped) {
      camera.position.lerp(desired, 1 - Math.exp(-CAMERA.smoothing * frameTime));
    } else {
      camera.position.copy(desired);
      snapped = true;
    }
    lookAt.set(target.x + fx * CAMERA.lookAhead, target.y + CAMERA.lookHeight, target.z + fz * CAMERA.lookAhead);
    camera.lookAt(lookAt);
  }

  return {
    camera,
    update,
    /** Proximo update vai direto para a posicao desejada (ex.: reset do kart). */
    snap() {
      snapped = false;
    },
  };
}

const HEAD_CENTER_ABOVE_SEAT = 0.49; // m - torso (0,4) + 0,9 x raio da cabeca (ver kart/kartModel.js)

/**
 * Camera em 1a pessoa: o olho fica no capacete do piloto e mira a frente do nariz. A posicao e o heading vem
 * do modelo (ja interpolados), entao acompanha o kart sem atraso.
 * @param {number} aspect
 */
export function createFirstPersonCamera(aspect) {
  const camera = new PerspectiveCamera(FIRST_PERSON.fov, aspect, 0.05, 1000);
  const look = new Vector3();
  return {
    camera,
    /**
     * @param {import('three').Object3D} root raiz do modelo do kart (position, rotation.y)
     * @param {import('../physics/kartState.js').KartTypeName} type
     */
    update(root, type) {
      const { seat } = KART_SHAPES[type];
      const h = root.rotation.y;
      const sinH = Math.sin(h);
      const cosH = Math.cos(h);
      const eyeY = root.position.y + seat.y + HEAD_CENTER_ABOVE_SEAT + FIRST_PERSON.eyeAboveHead;
      camera.position.set(root.position.x + sinH * seat.z, eyeY, root.position.z + cosH * seat.z);
      look.set(
        camera.position.x + sinH * FIRST_PERSON.lookAhead,
        eyeY - FIRST_PERSON.lookDown,
        camera.position.z + cosH * FIRST_PERSON.lookAhead,
      );
      camera.lookAt(look);
    },
  };
}
