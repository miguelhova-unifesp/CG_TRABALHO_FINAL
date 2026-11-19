/* Modelo hierarquico do kart (21 nos, igual para os 4 tipos).

 root                      posicao/heading (interpolados do KartState)
 ├─ chassis                rola/arfa (animacao procedural, so le o estado)
 │  ├─ body                carcaca
 │  ├─ windows             cabine (vidro)
 │  ├─ number              placa traseira
 │  ├─ wing                aerofolio traseiro (opcional por kart)
 │  ├─ exhaust             escapamento (origem da chama do boost)
 │  ├─ steeringColumn      coluna de direcao
 │  ├─ steeringWheel       volante: gira com o esterco visual das rodas
 │  ├─ armL, armR          bracos: do ombro ate a mao no aro do volante
 │  └─ driver
 │     ├─ torso
 │     └─ head             gira para onde o kart realmente vai
 │        └─ helmet
 ├─ steerFL -> wheelFL     pivo de esterco -> no de giro
 ├─ steerFR -> wheelFR
 ├─ wheelRL
 └─ wheelRR
*/ 

import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { KART_RIG, KART_TYPES } from '../config/tuning.js';
import { createHelmetTexture, createNumberTexture, getMaterials } from '../render/materials.js';
import { poseSteering } from './kartAnimation.js';
import { createRig } from './kartRig.js';
import { KART_SHAPES } from './kartShapes.js';
import { ATLAS_RECTS, HELMET_SPHERE, HELMET_TEXTURE_SIZE, HELMET_LAYOUT, applyBodyBoxUV, remapToAtlas } from './kartUV.js';

const BEVEL = 0.05; // m - arredondamento das arestas da carcaca/cabine
const HELMET_RADIUS = 0.14; // m
const HEAD_RADIUS = 0.1; // m
const TORSO_HEIGHT = 0.4; // m

// Pecas iguais em todos os tipos (criadas uma vez): volante, coluna, escapamento, braco, aerofolio
const extraCache = { geometries: null };
function getExtraGeometries() {
  if (extraCache.geometries) return extraCache.geometries;
  // Volante: aro + 2 raios (plano XY, face para +Z). Um so BufferGeometry (merge).
  const R = KART_RIG.rimRadius;
  const wheel = mergeGeometries([
    new TorusGeometry(R, 0.018, 8, 20),
    new BoxGeometry(2 * R, 0.024, 0.02),
    new BoxGeometry(0.024, R, 0.02).translate(0, -R / 2, 0),
  ]);
  // Coluna de direcao: cilindro com o eixo em +Y (o modelo a orienta uma vez, e ela nao anima)
  const column = new CylinderGeometry(0.022, 0.022, KART_RIG.columnLength, 8);
  const exhaust = new CylinderGeometry(0.045, 0.055, 0.26, 12).rotateX(Math.PI / 2); // eixo em Z
  // Braco: cilindro de comprimento 1 com a base na origem e o eixo em +Y (a animacao escala e orienta)
  const arm = remapToAtlas(new CylinderGeometry(0.032, 0.028, 1, 8).translate(0, 0.5, 0), [ATLAS_RECTS.suit]); // manga: retangulo do macacao no atlas
  extraCache.geometries = { wheel, column, exhaust, arm };
  return extraCache.geometries;
}

function disposeExtraGeometries() {
  if (!extraCache.geometries) return;
  Object.values(extraCache.geometries).forEach((g) => g.dispose());
  extraCache.geometries = null;
}

// Geometrias compartilhadas por tipo 
const geometryCache = new Map();

/** Extruda um perfil lateral na largura do kart, centrado em x. */
function extrudeProfile(draw, width) {
  const shape = new Shape();
  draw(shape);
  const depth = width - 2 * BEVEL;
  const geometry = new ExtrudeGeometry(shape, {
    depth,
    curveSegments: 16,
    bevelEnabled: true,
    bevelThickness: BEVEL,
    bevelSize: BEVEL,
    bevelSegments: 3,
  });

  // Shape x -> kart z (frente), extrusao -> kart x
  geometry.rotateY(-Math.PI / 2);
  geometry.translate(depth / 2, 0, 0);
  geometry.computeVertexNormals();
  return geometry;
}

/** Aerofolio: lamina + 2 placas laterais + 2 suportes (um so BufferGeometry). Origem no centro da lamina. */
function createWingGeometry(shape) {
  const w = shape.bodyWidth * 0.92;
  const post = 0.22; // m - suportes descem ate a carcaca
  return mergeGeometries([
    new BoxGeometry(w, 0.035, 0.3), // lamina
    new BoxGeometry(0.03, 0.2, 0.34).translate(w / 2, 0.04, 0), // placas laterais
    new BoxGeometry(0.03, 0.2, 0.34).translate(-w / 2, 0.04, 0),
    new BoxGeometry(0.04, post, 0.06).translate(w * 0.28, -post / 2, 0), // suportes
    new BoxGeometry(0.04, post, 0.06).translate(-w * 0.28, -post / 2, 0),
  ]);
}

/** Capacete: esfera aberta embaixo, com a faixa da frente num 2o grupo de material (viseira). */

function createHelmetGeometry() {
  const { widthSegments, heightSegments, thetaLength } = HELMET_SPHERE;
  const geometry = new SphereGeometry(HELMET_RADIUS, widthSegments, heightSegments, 0, Math.PI * 2, 0, thetaLength);
  const index = geometry.index.array;
  const pos = geometry.attributes.position;
  const shell = [];
  const visor = [];
  for (let i = 0; i < index.length; i += 3) {
    let y = 0;
    let z = 0;
    for (let k = 0; k < 3; k++) {
      y += pos.getY(index[i + k]) / 3;
      z += pos.getZ(index[i + k]) / 3;
    }
    const isVisor = z > HELMET_RADIUS * 0.45 && y > -HELMET_RADIUS * 0.35 && y < HELMET_RADIUS * 0.35;
    (isVisor ? visor : shell).push(index[i], index[i + 1], index[i + 2]);
  }
  geometry.setIndex([...shell, ...visor]);
  geometry.clearGroups();
  geometry.addGroup(0, shell.length, 0);
  geometry.addGroup(shell.length, visor.length, 1);
  return geometry;
}

/**
 * Geometrias de um tipo de kart (cacheadas), ja com os UVs do atlas (ver kartUV.js).
 * Exportada para os testes e para scripts/export-uv-layouts.js.
 * @param {import('../physics/kartState.js').KartTypeName} type
 */
export function getKartGeometries(type) {
  if (geometryCache.has(type)) return geometryCache.get(type);
  const shape = KART_SHAPES[type];
  const R = ATLAS_RECTS;
  const tire = new CylinderGeometry(shape.wheelRadius, shape.wheelRadius, shape.wheelWidth, 24);
  tire.rotateZ(Math.PI / 2); // eixo da roda = X local: o proprio Mesh e o no de giro
  // grupos do cilindro: 0 = banda (u da a volta inteira), 1 e 2 = tampas (UV radial)
  remapToAtlas(tire, [R.tread, R.hub, R.hub]);
  const geometries = {
    body: applyBodyBoxUV(extrudeProfile(shape.body, shape.bodyWidth)),
    cabin: extrudeProfile(shape.cabin, shape.cabinWidth), // vidro, sem textura
    plate: new PlaneGeometry(0.3, 0.3),
    tire,
    torso: remapToAtlas(new CylinderGeometry(0.15, 0.19, TORSO_HEIGHT, 12), [R.suit]),
    head: remapToAtlas(new SphereGeometry(HEAD_RADIUS, 14, 10), [R.skin]),
    helmet: createHelmetGeometry(), // UV parametrico da esfera (CanvasTexture por kart)
    wing: createWingGeometry(shape),
  };
  geometries.body.computeBoundingBox();
  geometryCache.set(type, geometries);
  return geometries;
}

/**
 * 1a pessoa: esconde o torso, a cabeca (e o capacete) e o vidro da cabine, para a camera no capacete nao ficar
 * "dentro" deles; o volante, a coluna e os bracos continuam visiveis (as maos no volante). So visibilidade:
 * nao toca em geometria nem em estado.
 * @param {{ nodes: Record<string, import('three').Object3D> }} model
 * @param {boolean} firstPerson
 */
export function setCockpitView(model, firstPerson) {
  model.nodes.torso.visible = !firstPerson;
  model.nodes.head.visible = !firstPerson;
  model.nodes.windows.visible = !firstPerson;
}

export function disposeKartGeometries() {
  for (const geometries of geometryCache.values()) {
    Object.values(geometries).forEach((g) => g instanceof BufferGeometry && g.dispose());
  }
  geometryCache.clear();
  disposeExtraGeometries();
}

function mesh(name, geometry, material) {
  const m = new Mesh(geometry, material);
  m.name = name;
  m.castShadow = true;
  return m;
}

/**
 * @param {{ type: import('../physics/kartState.js').KartTypeName, color: number, number: number, wing?: boolean }} options
 * @returns {{
 *   root: Group,
 *   nodes: Record<string, import('three').Object3D>,
 *   helmetTexture: import('three').CanvasTexture,
 *   wheelRadius: number,
 *   anim: { frontSpin: number, rearSpin: number },
 *   dispose: () => void,
 * }}
 */
export function createKartModel({ type, color, number, wing: withWing = false }) {
  const shape = KART_SHAPES[type];
  const g = getKartGeometries(type);
  const extra = getExtraGeometries();
  const shared = getMaterials();

  // Por instancia: cor da carcaca (tinge o atlas compartilhado), textura do numero e do capacete
  const paint = new MeshStandardMaterial({ map: shared.textures.kartAtlas, color, roughness: 0.35, metalness: 0.4 });
  paint.userData.untexturedColor = color; // modo debug "sem textura": continua na cor do kart
  const numberTexture = createNumberTexture(number);
  const plateMaterial = new MeshStandardMaterial({ map: numberTexture, roughness: 0.6 });
  // Capacete: faixa + numero desenhados em canvas na cor do kart (o material fica branco)
  const helmetTexture = createHelmetTexture({ color, number, size: HELMET_TEXTURE_SIZE, layout: HELMET_LAYOUT });
  const helmetMaterial = new MeshStandardMaterial({ map: helmetTexture, roughness: 0.3, metalness: 0.1 });
  helmetMaterial.userData.untexturedColor = color;

  const root = new Group();
  root.name = `kart-${type}-${number}`;

  const chassis = new Group();
  chassis.name = 'chassis';
  const body = mesh('body', g.body, paint);
  const windows = mesh('windows', g.cabin, shared.glass);
  windows.castShadow = false;
  const plate = mesh('number', g.plate, plateMaterial);
  plate.castShadow = false;
  plate.position.set(0, shape.plateY, g.body.boundingBox.min.z - 0.005);
  plate.rotation.y = Math.PI; // virada para -Z (traseira)

  const driver = new Group();
  driver.name = 'driver';
  driver.position.set(0, shape.seat.y, shape.seat.z);
  const torso = mesh('torso', g.torso, shared.suit);
  torso.position.y = TORSO_HEIGHT / 2;
  const head = mesh('head', g.head, shared.skin);
  head.position.y = TORSO_HEIGHT + HEAD_RADIUS * 0.9;
  const helmet = mesh('helmet', g.helmet, [helmetMaterial, shared.visor]);
  helmet.position.y = HELMET_RADIUS - HEAD_RADIUS; // casco centrado um pouco acima da cabeca

  head.add(helmet);
  driver.add(torso, head);

  // Aerofolio (opcional): mesma geometria para todos, so aparece nos karts que o escolheram
  const wing = mesh('wing', g.wing, shared.carbon);
  wing.position.set(0, shape.wing.y, shape.wing.z);
  wing.visible = withWing;
  // Escapamento: ponta para fora da traseira; a chama do boost nasce aqui
  const exhaust = mesh('exhaust', extra.exhaust, shared.metal);
  exhaust.position.set(shape.exhaust.x, shape.exhaust.y, g.body.boundingBox.min.z - 0.05);
  exhaust.castShadow = false;

  // Volante e coluna no espaco do chassi (o cubo fica acima do topo da carcaca, ver KartShape.hub)
  const rig = createRig(type);
  const steeringWheel = mesh('steeringWheel', extra.wheel, shared.carbon);
  steeringWheel.position.set(rig.hub.x, rig.hub.y, rig.hub.z);
  steeringWheel.rotation.order = 'XYZ'; // gira em torno do proprio eixo (Z) e depois inclina (X): ver kartRig.js
  steeringWheel.rotation.x = rig.tilt;
  steeringWheel.castShadow = false;
  const steeringColumn = mesh('steeringColumn', extra.column, shared.carbon);
  const down = Math.sin(rig.tilt) * KART_RIG.columnLength * 0.5;
  const fwd = Math.cos(rig.tilt) * KART_RIG.columnLength * 0.5;
  steeringColumn.position.set(rig.hub.x, rig.hub.y - down, rig.hub.z + fwd); // do cubo para frente e para baixo
  steeringColumn.rotation.x = Math.PI / 2 + rig.tilt; // eixo Y -> (0, -sen(tilt), cos(tilt))
  steeringColumn.castShadow = false;

  // Bracos: cilindros de comprimento 1 (a animacao escala e orienta do ombro ate a mao)
  const armL = mesh('armL', extra.arm, shared.suit);
  const armR = mesh('armR', extra.arm, shared.suit);
  armL.position.set(rig.shoulder.x, rig.shoulder.y, rig.shoulder.z);
  armR.position.set(-rig.shoulder.x, rig.shoulder.y, rig.shoulder.z);

  chassis.add(body, windows, plate, wing, exhaust, steeringColumn, steeringWheel, armL, armR, driver);
  root.add(chassis);

  // Rodas expostas, fora da carcaca; entre-eixos vem do tuning (mesma fonte da fisica)
  const halfBase = KART_TYPES[type].wheelBase / 2;
  const wheelX = shape.bodyWidth / 2 + shape.wheelWidth / 2 - 0.02;
  const tireMaterials = [shared.tireTread, shared.tireCap, shared.tireCap];
  const nodes = {
    root, chassis, body, windows, number: plate, wing, exhaust, steeringColumn, steeringWheel, armL, armR,
    driver, torso, head, helmet,
  };

  for (const [side, x] of [['L', wheelX], ['R', -wheelX]]) {
    // Frente: pivo de esterco (rotation.y) separado do no de giro (rotation.x)
    const steer = new Group();
    steer.name = `steerF${side}`;
    steer.position.set(x, shape.wheelRadius, halfBase);
    const front = mesh(`wheelF${side}`, g.tire, tireMaterials);
    steer.add(front);
    const rear = mesh(`wheelR${side}`, g.tire, tireMaterials);
    rear.position.set(x, shape.wheelRadius, -halfBase);
    root.add(steer, rear);
    nodes[steer.name] = steer;
    nodes[front.name] = front;
    nodes[rear.name] = rear;
  }

  const model = {
    root,
    nodes,
    helmetTexture, // lido pelo export de layout UV (modo debug)
    wheelRadius: shape.wheelRadius,
    rig, // geometria do volante e dos bracos (kart/kartRig.js)
    // estado so visual (nunca no KartState): giro das rodas, roll/pitch do chassi, giro da cabeca e o filtro da
    // aceleracao longitudinal medida entre frames
    anim: { frontSpin: 0, rearSpin: 0, roll: 0, pitch: 0, headYaw: 0, aLong: 0, prevForward: 0 },
    dispose() {
      paint.dispose();
      plateMaterial.dispose();
      numberTexture.dispose();
      helmetMaterial.dispose();
      helmetTexture.dispose();
      root.removeFromParent();
    },
  };
  poseSteering(model, 0); // pose inicial: volante reto e bracos nas maos (sem depender da animacao)
  return model;
}
