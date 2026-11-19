// Linha de chegada visivel em s = 0: faixa quadriculada no asfalto + portico com faixa quadriculada.
// Posicao e orientacao saem da spline (samplePose), nada e posicionado a mao.
import { BoxGeometry, BufferAttribute, BufferGeometry, Group, Mesh } from 'three';
import { TRACK_GEN } from '../config/tuning.js';
import { samplePose } from './trackGeometry.js';

const LINE_LIFT = 0.006; // m - acima do asfalto (com polygonOffset no material, sem z-fighting)
const POST_SIZE = 0.45; // m - secao dos postes
const BEAM_HEIGHT = 1.2; // m - altura da viga (faixa quadriculada nas 2 faces)
const BEAM_DEPTH = 0.5; // m

/**
 * Faixa de largura = asfalto, comprimento TRACK_GEN.finishLine.length centrado em s = 0.
 * u: 0 na borda esquerda, 1 na direita; v: 0 antes da linha, 1 depois.
 * @param {import('./trackGeometry.js').TrackSamples} samples
 */
export function createFinishLineGeometry(samples) {
  const half = samples.width / 2;
  const len = TRACK_GEN.finishLine.length;
  const y = TRACK_GEN.asphaltY + LINE_LIFT;
  const pose = { x: 0, z: 0, heading: 0 };
  const positions = [];
  const uvs = [];
  for (const [s, v] of [[-len / 2, 0], [len / 2, 1]]) {
    for (const [d, u] of [[half, 0], [-half, 1]]) {
      samplePose(samples, s, d, pose);
      positions.push(pose.x, y, pose.z);
      uvs.push(u, v);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  // vertices: 0 = antes/esq, 1 = antes/dir, 2 = depois/esq, 3 = depois/dir; triangulos virados
  // para +Y (o teste confere)
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * @param {import('./trackGeometry.js').TrackSamples} samples
 * @param {{ finishLine: import('three').Material, finishBanner: import('three').Material,
 *   gantry: import('three').Material }} materials
 * @returns {{ group: Group, dispose: () => void }}
 */
export function createFinishLine(samples, materials) {
  const { gantryHeight, postOffset } = TRACK_GEN.finishLine;
  const group = new Group();
  group.name = 'finishLine';

  const line = new Mesh(createFinishLineGeometry(samples), materials.finishLine);
  line.name = 'finishStripe';
  line.receiveShadow = true;

  // Portico montado no espaco local da linha (X = lateral, Z = sentido da corrida) e girado pelo heading
  const gantry = new Group();
  const pose = samplePose(samples, 0, 0);
  gantry.position.set(pose.x, 0, pose.z);
  gantry.rotation.y = pose.heading;
  const postGeometry = new BoxGeometry(POST_SIZE, gantryHeight, POST_SIZE);
  const beamGeometry = new BoxGeometry(2 * postOffset + POST_SIZE, BEAM_HEIGHT, BEAM_DEPTH);
  for (const x of [postOffset, -postOffset]) {
    const post = new Mesh(postGeometry, materials.gantry);
    post.position.set(x, gantryHeight / 2, 0);
    post.castShadow = true;
    gantry.add(post);
  }
  // BoxGeometry: grupos +x, -x, +y, -y, +z, -z -> faixa quadriculada nas faces da frente e de tras
  const m = materials;
  const beam = new Mesh(beamGeometry, [m.gantry, m.gantry, m.gantry, m.gantry, m.finishBanner, m.finishBanner]);
  beam.position.y = gantryHeight + BEAM_HEIGHT / 2;
  beam.castShadow = true;
  gantry.add(beam);

  group.add(line, gantry);
  return {
    group,
    dispose() {
      line.geometry.dispose();
      postGeometry.dispose();
      beamGeometry.dispose();
      group.removeFromParent();
    },
  };
}
