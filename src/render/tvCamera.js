// Camera de TV do replay. Fica parada do lado da pista olhando pro jogador e troca de lugar de
// tempos em tempos. Perto da chegada ela vai pro portico pra pegar a bandeirada.
import { PerspectiveCamera, Vector3 } from 'three';
import { TV } from '../config/tuning.js';
import { samplePose } from '../track/trackGeometry.js';

/**
 * Escolhe qual posicao de camera usar:
 * - perto da chegada: 'finish'
 * - no tunel: 'follow' (vai atras do kart, senao a camera ficaria do outro lado da parede)
 * - no resto: uma das posicoes da lista, trocando a cada TV.cutSeconds e alternando o lado
 * @param {number} time s desde o inicio do replay
 * @param {number} s arco do kart na pista (m)
 * @param {number} length comprimento da volta (m)
 * @param {{ start: number, end: number } | null} [tunnel] trecho do tunel (arco, m)
 * @returns {{ key: number, finish: boolean, follow: boolean, shot: number, side: 1 | -1 }}
 */
export function chooseTvShot(time, s, length, tunnel = null) {
  const toLine = Math.min(s, length - s); // distancia ate a linha (antes ou depois)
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
 * @param {{ start: number, end: number } | null} [tunnel] trecho do tunel
 */
export function createTvCamera(aspect, samples, tunnel = null) {
  const camera = new PerspectiveCamera(TV.shots[0].fov, aspect, 0.1, 1000);
  const look = new Vector3();
  const aim = new Vector3();
  const pose = { x: 0, z: 0, heading: 0 };
  let key = null; // posicao atual (null = nenhuma ainda)

  return {
    camera,
    // reseta pra um replay novo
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
        // vai atras do kart
        samplePose(samples, s - TV.followBehind, 0, pose);
        camera.position.set(pose.x, TV.followHeight, pose.z);
        if (key !== -2) {
          camera.fov = TV.followFov;
          camera.updateProjectionMatrix();
          look.set(target.x, target.y + 0.6, target.z);
          key = -2;
        }
      } else if (pick.key !== key) {
        // trocou de posicao: coloca a camera do lado da pista, um pouco a frente do kart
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
