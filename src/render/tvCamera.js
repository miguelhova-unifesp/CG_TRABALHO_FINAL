// Camera de TV do replay: tomadas fixas ao lado da pista que trocam de tempos em tempos e acompanham o kart
// do jogador; perto da linha de chegada ela fica no portico e pega a bandeirada. So render (nao toca na
// simulacao). Posicoes saem da spline (samplePose): mudar a pista muda as tomadas.
import { PerspectiveCamera, Vector3 } from 'three';
import { TV } from '../config/tuning.js';
import { samplePose } from '../track/trackGeometry.js';

/**
 * Escolhe a tomada. Pura (testada): perto da linha de chegada = 'finish'; no tunel (ou com a tomada caindo
 * nele) = 'follow' (segue o kart por tras, porque uma camera ao lado da pista ficaria atras da parede); senao
 * uma tomada da lista que troca a cada TV.cutSeconds, alternando o lado da pista.
 * @param {number} time s desde o inicio do replay
 * @param {number} s arco do kart na pista (m)
 * @param {number} length comprimento da volta (m)
 * @param {{ start: number, end: number } | null} [tunnel] trecho do tunel (arco, m)
 * @returns {{ key: number, finish: boolean, follow: boolean, shot: number, side: 1 | -1 }}
 */
export function chooseTvShot(time, s, length, tunnel = null) {
  const toLine = Math.min(s, length - s); // distancia ate a linha, antes ou depois
  if (toLine < TV.finishDistance) return { key: -1, finish: true, follow: false, shot: 0, side: 1 };
  const index = Math.floor(time / TV.cutSeconds);
  const shot = index % TV.shots.length;
  const inTunnel = (x) => tunnel !== null && x >= tunnel.start - TV.tunnelMargin && x <= tunnel.end + TV.tunnelMargin;
  if (inTunnel(s) || inTunnel(s + TV.shots[shot].ahead)) return { key: -2, finish: false, follow: true, shot, side: 1 };
  return { key: index, finish: false, follow: false, shot, side: index % 2 === 0 ? 1 : -1 };
}

/**
 * @param {number} aspect
 * @param {import('../track/trackGeometry.js').TrackSamples} samples
 * @param {{ start: number, end: number } | null} [tunnel] trecho do tunel (a camera nunca fica atras da parede dele)
 */
export function createTvCamera(aspect, samples, tunnel = null) {
  const camera = new PerspectiveCamera(TV.shots[0].fov, aspect, 0.1, 1000);
  const look = new Vector3();
  const aim = new Vector3();
  const pose = { x: 0, z: 0, heading: 0 };
  let key = null; // tomada atual (null = ainda nao escolheu)

  return {
    camera,
    /** Volta ao inicio (novo replay). */
    reset() {
      key = null;
    },
    /**
     * @param {Vector3} target posicao do kart que a TV acompanha
     * @param {number} s arco dele na pista
     * @param {number} time s desde o inicio do replay
     * @param {number} frameTime s
     */
    update(target, s, time, frameTime) {
      const pick = chooseTvShot(time, s, samples.length, tunnel);
      if (pick.follow) {
        // segue por tras, dentro da pista (a posicao anda com o kart a cada frame)
        samplePose(samples, s - TV.followBehind, 0, pose);
        camera.position.set(pose.x, TV.followHeight, pose.z);
        if (key !== -2) {
          camera.fov = TV.followFov;
          camera.updateProjectionMatrix();
          look.set(target.x, target.y + 0.6, target.z);
          key = -2;
        }
      } else if (pick.key !== key) {
        // corte: posiciona a camera a frente/atras do kart (no momento do corte) ao lado da pista
        if (pick.finish) {
          samplePose(samples, 0, TV.finishLateral, pose);
          camera.position.set(pose.x, TV.finishHeight, pose.z);
          camera.fov = TV.finishFov;
        } else {
          const shot = TV.shots[pick.shot];
          samplePose(samples, s + shot.ahead, pick.side * shot.lateral, pose);
          camera.position.set(pose.x, shot.height, pose.z);
          camera.fov = shot.fov;
        }
        camera.updateProjectionMatrix();
        look.set(target.x, target.y + 0.6, target.z);
        key = pick.key;
      }
      aim.set(target.x, target.y + 0.6, target.z);
      look.lerp(aim, 1 - Math.exp(-TV.lookSmoothing * frameTime));
      camera.lookAt(look);
    },
  };
}
