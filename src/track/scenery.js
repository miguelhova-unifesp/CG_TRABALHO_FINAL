// Cenario procedural: arvores, placas de chevron nas curvas fechadas, cones e arquibancada na reta.
// planScenery (puro, RNG com seed, testado) decide ONDE; createScenery monta as malhas (InstancedMesh).
// Tudo sai da spline e da seed (regra 5 e 6): sem modelos externos.
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { SCENERY, TRACK_GEN } from '../config/tuning.js';
import { createRng } from '../core/rng.js';
import { samplePose, wrapArc } from './trackGeometry.js';

const TRUNK_HEIGHT = 2.2; // m
const CROWN_HEIGHT = 4.6; // m
const CONE_SPACING = 3; // m - entre cones ao longo da curva
const SIGN_SIZE = [1.6, 0.9]; // m - placa de chevron
const SIGN_HEIGHT = 1.3; // m - centro da placa
const STAND_ROOF_HEIGHT = 3; // m - acima do degrau mais alto
const STAND_MARGIN = 6; // m - em volta da arquibancada, sem arvores

/**
 * @typedef {object} SceneryPlan
 * @property {Array<{ x: number, z: number, scale: number, rotation: number, tone: number }>} trees
 * @property {Array<{ x: number, z: number, heading: number, dir: number }>} signs dir = +1 curva a
 *   esquerda, -1 a direita (lado para onde o chevron aponta); heading = placa virada para quem chega
 * @property {Array<{ x: number, z: number }>} cones
 * @property {{ x: number, z: number, heading: number, length: number, offset: number }} grandstand
 *   centro da frente da arquibancada; heading da pista ali (a arquibancada cresce para a esquerda)
 */

/**
 * Trechos com raio menor que SCENERY.signMaxRadius: devolve o apice (amostra de maior curvatura) de
 * cada trecho contiguo.
 * @param {import('./trackGeometry.js').TrackSamples} samples
 */
export function tightCurveApexes(samples) {
  const { count, curvature } = samples;
  const kMin = 1 / SCENERY.signMaxRadius;
  const apexes = [];
  // comeca numa amostra fora de curva para nao partir um trecho na emenda
  let start = 0;
  while (start < count && Math.abs(curvature[start]) >= kMin) start++;
  let best = -1;
  for (let j = 1; j <= count; j++) {
    const i = (start + j) % count;
    const k = Math.abs(curvature[i]);
    if (k >= kMin) {
      if (best < 0 || k > Math.abs(curvature[best])) best = i;
    } else if (best >= 0) {
      apexes.push(best);
      best = -1;
    }
  }
  return apexes;
}

/**
 * @param {import('./trackGeometry.js').TrackSamples} samples
 * @param {{ surfaceAt: Function }} query consulta da pista (track/trackQuery.js)
 * @returns {SceneryPlan}
 */
export function planScenery(samples, query) {
  const rng = createRng(SCENERY.seed);
  const L = samples.length;
  const pose = { x: 0, z: 0, heading: 0 };
  const info = { onAsphalt: false, index: 0, lateral: 0, offset: 0, s: 0 };

  // Arquibancada: lado esquerdo da reta principal, de `from` a `to` em volta da linha de chegada
  const gs = SCENERY.grandstand;
  const depth = gs.steps * gs.stepDepth;
  samplePose(samples, (gs.from + gs.to) / 2, gs.offset, pose);
  const grandstand = { x: pose.x, z: pose.z, heading: pose.heading, length: gs.to - gs.from, offset: gs.offset };

  // Curvas fechadas: chevrons por fora, cones por dentro
  const signs = [];
  const cones = [];
  for (const i of tightCurveApexes(samples)) {
    const s0 = samples.dist[i];
    const dir = samples.curvature[i] > 0 ? 1 : -1;
    for (let j = 0; j < SCENERY.signsPerCurve; j++) {
      const s = s0 + (j - (SCENERY.signsPerCurve - 1) / 2) * SCENERY.signGap;
      samplePose(samples, s, -dir * SCENERY.signOffset, pose);
      signs.push({ x: pose.x, z: pose.z, heading: pose.heading + Math.PI, dir });
    }
    for (let j = 0; j < SCENERY.conesPerCurve; j++) {
      const s = s0 + (j - (SCENERY.conesPerCurve - 1) / 2) * CONE_SPACING;
      samplePose(samples, s, dir * SCENERY.coneOffset, pose);
      cones.push({ x: pose.x, z: pose.z });
    }
  }

  // Arvores: sorteadas na area da grama, longe da pista e fora da arquibancada
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < samples.count; i++) {
    minX = Math.min(minX, samples.px[i]);
    maxX = Math.max(maxX, samples.px[i]);
    minZ = Math.min(minZ, samples.pz[i]);
    maxZ = Math.max(maxZ, samples.pz[i]);
  }
  const margin = TRACK_GEN.grassMargin * 0.8;
  const trees = [];
  for (let tries = 0; trees.length < SCENERY.trees && tries < SCENERY.trees * 30; tries++) {
    const x = minX - margin + rng() * (maxX - minX + 2 * margin);
    const z = minZ - margin + rng() * (maxZ - minZ + 2 * margin);
    const scale = SCENERY.treeScale[0] + rng() * (SCENERY.treeScale[1] - SCENERY.treeScale[0]);
    const rotation = rng() * Math.PI * 2;
    const tone = rng();
    query.surfaceAt(x, z, -1, info);
    if (info.lateral < SCENERY.treeMinOffset) continue;
    let rel = wrapArc(samples, info.s);
    if (rel > L / 2) rel -= L;
    const inStand =
      rel > gs.from - STAND_MARGIN && rel < gs.to + STAND_MARGIN &&
      info.offset > gs.offset - STAND_MARGIN && info.offset < gs.offset + depth + STAND_MARGIN;
    if (inStand) continue;
    trees.push({ x, z, scale, rotation, tone });
  }

  return { trees, signs, cones, grandstand };
}

/** Placa de chevron (">>" preto no amarelo), desenhada em canvas. */
function createChevronTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 144;
  const g = canvas.getContext('2d');
  g.fillStyle = '#f2c919';
  g.fillRect(0, 0, 256, 144);
  g.fillStyle = '#141414';
  for (const x0 of [40, 130]) {
    g.beginPath();
    g.moveTo(x0, 16);
    g.lineTo(x0 + 34, 16);
    g.lineTo(x0 + 90, 72);
    g.lineTo(x0 + 34, 128);
    g.lineTo(x0, 128);
    g.lineTo(x0 + 56, 72);
    g.closePath();
    g.fill();
  }
  g.lineWidth = 8;
  g.strokeStyle = '#141414';
  g.strokeRect(4, 4, 248, 136);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/**
 * @param {SceneryPlan} plan
 * @param {{ concrete: import('three').Material }} materials (o concreto e compartilhado com o tunel)
 * @returns {{ group: Group, dispose: () => void }}
 */
export function createScenery(plan, materials) {
  const group = new Group();
  group.name = 'scenery';
  const owned = []; // geometrias, materiais e texturas criados aqui (dispose)
  const own = (x) => (owned.push(x), x);

  const m = new Matrix4();
  const q = new Quaternion();
  const e = new Euler();
  const p = new Vector3();
  const sc = new Vector3();
  const color = new Color();
  const place = (mesh, k, x, y, z, rotY, s = 1) => {
    q.setFromEuler(e.set(0, rotY, 0));
    mesh.setMatrixAt(k, m.compose(p.set(x, y, z), q, sc.set(s, s, s)));
  };

  // Arvores: tronco + copa conica (low poly), cor da copa variando por arvore
  const trunkGeo = own(new CylinderGeometry(0.22, 0.32, TRUNK_HEIGHT, 7).translate(0, TRUNK_HEIGHT / 2, 0));
  const crownGeo = own(new ConeGeometry(1.8, CROWN_HEIGHT, 8).translate(0, TRUNK_HEIGHT + CROWN_HEIGHT / 2 - 0.4, 0));
  const trunkMat = own(new MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.9 }));
  const crownMat = own(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true }));
  const trunks = new InstancedMesh(trunkGeo, trunkMat, plan.trees.length);
  const crowns = new InstancedMesh(crownGeo, crownMat, plan.trees.length);
  plan.trees.forEach((t, k) => {
    place(trunks, k, t.x, 0, t.z, t.rotation, t.scale);
    place(crowns, k, t.x, 0, t.z, t.rotation, t.scale);
    crowns.setColorAt(k, color.setHSL(0.27 + t.tone * 0.08, 0.5, 0.22 + t.tone * 0.1));
  });
  trunks.castShadow = crowns.castShadow = true;
  trunks.name = 'treeTrunks';
  crowns.name = 'treeCrowns';

  // Placas: chevron apontando para o lado da curva (textura espelhada para as curvas a esquerda)
  const chevron = own(createChevronTexture());
  const chevronLeft = own(chevron.clone());
  chevronLeft.repeat.x = -1;
  chevronLeft.offset.x = 1;
  chevronLeft.needsUpdate = true;
  const boardGeo = own(new PlaneGeometry(...SIGN_SIZE).translate(0, SIGN_HEIGHT, 0));
  const postGeo = own(new CylinderGeometry(0.05, 0.05, SIGN_HEIGHT, 6).translate(0, SIGN_HEIGHT / 2, -0.03));
  const postMat = own(new MeshStandardMaterial({ color: 0x9a9da3, metalness: 0.5, roughness: 0.5 }));
  const boards = [];
  for (const [dir, map] of [[-1, chevron], [1, chevronLeft]]) {
    const list = plan.signs.filter((s) => s.dir === dir);
    if (!list.length) continue;
    const mat = own(new MeshStandardMaterial({ map, roughness: 0.6, side: DoubleSide }));
    const mesh = new InstancedMesh(boardGeo, mat, list.length);
    list.forEach((s, k) => place(mesh, k, s.x, 0, s.z, s.heading));
    mesh.castShadow = true;
    mesh.name = dir > 0 ? 'signsLeft' : 'signsRight';
    boards.push(mesh);
  }
  const posts = new InstancedMesh(postGeo, postMat, Math.max(1, plan.signs.length));
  plan.signs.forEach((s, k) => place(posts, k, s.x, 0, s.z, s.heading));
  posts.count = plan.signs.length;
  posts.name = 'signPosts';

  // Cones laranja
  const coneGeo = own(new ConeGeometry(0.22, 0.6, 12).translate(0, 0.3, 0));
  const coneMat = own(new MeshStandardMaterial({ color: 0xff6a13, roughness: 0.6 }));
  const cones = new InstancedMesh(coneGeo, coneMat, Math.max(1, plan.cones.length));
  plan.cones.forEach((c, k) => place(cones, k, c.x, 0, c.z, 0));
  cones.count = plan.cones.length;
  cones.castShadow = true;
  cones.name = 'cones';

  // Arquibancada: degraus de concreto, fileiras de assentos coloridos e cobertura sobre 2 pilares.
  // Montada no espaco local (X = afastando da pista para a esquerda, Z = ao longo da reta).
  const gs = SCENERY.grandstand;
  const stand = new Group();
  stand.name = 'grandstand';
  stand.position.set(plan.grandstand.x, 0, plan.grandstand.z);
  stand.rotation.y = plan.grandstand.heading;
  const len = plan.grandstand.length;
  const seatMat = own(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }));
  const seatGeo = own(new BoxGeometry(0.5, 0.25, len - 1));
  const seats = new InstancedMesh(seatGeo, seatMat, gs.steps);
  const seatColors = [0xd7262e, 0x2f6fd6, 0xf2c919, 0x2fa64a, 0xeeeeee];
  for (let k = 0; k < gs.steps; k++) {
    const h = (k + 1) * gs.stepHeight;
    const step = new Mesh(own(new BoxGeometry(gs.stepDepth, h, len)), materials.concrete);
    step.position.set((k + 0.5) * gs.stepDepth, h / 2, 0);
    step.castShadow = step.receiveShadow = true;
    stand.add(step);
    place(seats, k, (k + 0.5) * gs.stepDepth, h + 0.125, 0, 0);
    seats.setColorAt(k, color.setHex(seatColors[k % seatColors.length]));
  }
  const depth = gs.steps * gs.stepDepth;
  const roofY = gs.steps * gs.stepHeight + STAND_ROOF_HEIGHT;
  const roof = new Mesh(own(new BoxGeometry(depth + 1, 0.25, len + 2)), materials.concrete);
  roof.position.set(depth / 2, roofY, 0);
  roof.castShadow = true;
  stand.add(roof, seats);
  const pillarGeo = own(new BoxGeometry(0.4, roofY, 0.4));
  for (const z of [-len / 2, len / 2]) {
    const pillar = new Mesh(pillarGeo, materials.concrete);
    pillar.position.set(depth, roofY / 2, z);
    pillar.castShadow = true;
    stand.add(pillar);
  }

  group.add(trunks, crowns, ...boards, posts, cones, stand);
  const instanced = [trunks, crowns, ...boards, posts, cones, seats];
  return {
    group,
    dispose() {
      instanced.forEach((mesh) => mesh.dispose());
      owned.forEach((x) => x.dispose());
      group.removeFromParent();
    },
  };
}
