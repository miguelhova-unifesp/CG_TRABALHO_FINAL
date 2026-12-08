/* Modelo hierarquico do kart. Sao 21 nos e a arvore e a mesma pros 4 tipos.

 root                      posicao/heading (vem da fisica, interpolado)
 ├─ chassis                inclina nas curvas e freadas
 │  ├─ body                carcaca
 │  ├─ windows             cabine (vidro)
 │  ├─ number              placa traseira
 │  ├─ wing                aerofolio (opcional)
 │  ├─ exhaust             escapamento (de onde sai a chama do boost)
 │  ├─ steeringColumn      coluna de direcao
 │  ├─ steeringWheel       volante
 │  ├─ armL, armR          bracos
 │  └─ driver
 │     ├─ torso
 │     └─ head             olha pra onde o kart vai
 │        └─ helmet
 ├─ steerFL -> wheelFL     pivo da direcao -> roda girando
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

const BEVEL = 0.05; // m - chanfro das arestas
const HELMET_RADIUS = 0.14; // m
const HEAD_RADIUS = 0.1; // m
const TORSO_HEIGHT = 0.4; // m

// pecas iguais em todos os karts, criadas uma vez so
const extraCache = { geometries: null };
function getExtraGeometries() {
  if (extraCache.geometries) return extraCache.geometries;
  // volante: aro + 2 raios, tudo junto numa geometria
  const R = KART_RIG.rimRadius;
  const wheel = mergeGeometries([
    new TorusGeometry(R, 0.018, 8, 20),
    new BoxGeometry(2 * R, 0.024, 0.02),
    new BoxGeometry(0.024, R, 0.02).translate(0, -R / 2, 0),
  ]);
  // coluna de direcao (fica parada, so e orientada uma vez)
  const column = new CylinderGeometry(0.022, 0.022, KART_RIG.columnLength, 8);
  const exhaust = new CylinderGeometry(0.045, 0.055, 0.26, 12).rotateX(Math.PI / 2); // eixo em Z
  // braco: cilindro de tamanho 1 com a base na origem, a animacao estica e gira
  const arm = remapToAtlas(new CylinderGeometry(0.032, 0.028, 1, 8).translate(0, 0.5, 0), [ATLAS_RECTS.suit]); // usa a textura do macacao
  extraCache.geometries = { wheel, column, exhaust, arm };
  return extraCache.geometries;
}

function disposeExtraGeometries() {
  if (!extraCache.geometries) return;
  Object.values(extraCache.geometries).forEach((g) => g.dispose());
  extraCache.geometries = null;
}

// geometrias de cada tipo (cache)
const geometryCache = new Map();

// extruda o perfil lateral na largura do kart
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

  // gira pra o x da Shape virar o z (frente) do kart
  geometry.rotateY(-Math.PI / 2);
  geometry.translate(depth / 2, 0, 0);
  geometry.computeVertexNormals();
  return geometry;
}

// aerofolio: asa, 2 placas nas pontas e 2 suportes. origem no centro da asa
function createWingGeometry(shape) {
  const w = shape.bodyWidth * 0.92;
  const post = 0.22; // m - altura dos suportes
  return mergeGeometries([
    new BoxGeometry(w, 0.035, 0.3), // asa
    new BoxGeometry(0.03, 0.2, 0.34).translate(w / 2, 0.04, 0), // placas laterais
    new BoxGeometry(0.03, 0.2, 0.34).translate(-w / 2, 0.04, 0),
    new BoxGeometry(0.04, post, 0.06).translate(w * 0.28, -post / 2, 0), // suportes
    new BoxGeometry(0.04, post, 0.06).translate(-w * 0.28, -post / 2, 0),
  ]);
}

// capacete: esfera aberta embaixo. os triangulos da frente vao pra outro grupo (viseira)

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
 * Geometrias de um tipo de kart, com os UVs do atlas. Ficam em cache.
 * (exportada porque os testes e o script de UV tambem usam)
 * @param {import('../physics/kartState.js').KartTypeName} type
 */
export function getKartGeometries(type) {
  if (geometryCache.has(type)) return geometryCache.get(type);
  const shape = KART_SHAPES[type];
  const R = ATLAS_RECTS;
  const tire = new CylinderGeometry(shape.wheelRadius, shape.wheelRadius, shape.wheelWidth, 24);
  tire.rotateZ(Math.PI / 2); // deita o cilindro pro eixo ficar em X
  // grupo 0 = banda de rodagem, 1 e 2 = laterais
  remapToAtlas(tire, [R.tread, R.hub, R.hub]);
  const geometries = {
    body: applyBodyBoxUV(extrudeProfile(shape.body, shape.bodyWidth)),
    cabin: extrudeProfile(shape.cabin, shape.cabinWidth), // vidro, sem textura
    plate: new PlaneGeometry(0.3, 0.3),
    tire,
    torso: remapToAtlas(new CylinderGeometry(0.15, 0.19, TORSO_HEIGHT, 12), [R.suit]),
    head: remapToAtlas(new SphereGeometry(HEAD_RADIUS, 14, 10), [R.skin]),
    helmet: createHelmetGeometry(), // usa o UV normal da esfera
    wing: createWingGeometry(shape),
  };
  geometries.body.computeBoundingBox();
  geometryCache.set(type, geometries);
  return geometries;
}

/**
 * Na camera em 1a pessoa esconde torso, cabeca e vidro (senao a camera fica dentro deles).
 * Volante e bracos continuam aparecendo.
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

  // o que e de cada kart: cor da pintura, numero e capacete
  const paint = new MeshStandardMaterial({ map: shared.textures.kartAtlas, color, roughness: 0.35, metalness: 0.4 });
  paint.userData.untexturedColor = color; // pro modo debug sem textura manter a cor
  const numberTexture = createNumberTexture(number);
  const plateMaterial = new MeshStandardMaterial({ map: numberTexture, roughness: 0.6 });
  // capacete desenhado num canvas com a cor do kart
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
  plate.rotation.y = Math.PI; // virada pra tras

  const driver = new Group();
  driver.name = 'driver';
  driver.position.set(0, shape.seat.y, shape.seat.z);
  const torso = mesh('torso', g.torso, shared.suit);
  torso.position.y = TORSO_HEIGHT / 2;
  const head = mesh('head', g.head, shared.skin);
  head.position.y = TORSO_HEIGHT + HEAD_RADIUS * 0.9;
  const helmet = mesh('helmet', g.helmet, [helmetMaterial, shared.visor]);
  helmet.position.y = HELMET_RADIUS - HEAD_RADIUS; // um pouco acima do centro da cabeca

  head.add(helmet);
  driver.add(torso, head);

  // aerofolio so aparece se o kart tiver
  const wing = mesh('wing', g.wing, shared.carbon);
  wing.position.set(0, shape.wing.y, shape.wing.z);
  wing.visible = withWing;
  // escapamento saindo um pouco pra fora da traseira
  const exhaust = mesh('exhaust', extra.exhaust, shared.metal);
  exhaust.position.set(shape.exhaust.x, shape.exhaust.y, g.body.boundingBox.min.z - 0.05);
  exhaust.castShadow = false;

  // volante e coluna (o centro do volante fica acima da carcaca, senao nao aparece)
  const rig = createRig(type);
  const steeringWheel = mesh('steeringWheel', extra.wheel, shared.carbon);
  steeringWheel.position.set(rig.hub.x, rig.hub.y, rig.hub.z);
  steeringWheel.rotation.order = 'XYZ'; // primeiro gira no proprio eixo, depois inclina
  steeringWheel.rotation.x = rig.tilt;
  steeringWheel.castShadow = false;
  const steeringColumn = mesh('steeringColumn', extra.column, shared.carbon);
  const down = Math.sin(rig.tilt) * KART_RIG.columnLength * 0.5;
  const fwd = Math.cos(rig.tilt) * KART_RIG.columnLength * 0.5;
  steeringColumn.position.set(rig.hub.x, rig.hub.y - down, rig.hub.z + fwd); // pra frente e pra baixo do volante
  steeringColumn.rotation.x = Math.PI / 2 + rig.tilt; // eixo Y -> (0, -sen(tilt), cos(tilt))
  steeringColumn.castShadow = false;

  // bracos (a animacao que posiciona)
  const armL = mesh('armL', extra.arm, shared.suit);
  const armR = mesh('armR', extra.arm, shared.suit);
  armL.position.set(rig.shoulder.x, rig.shoulder.y, rig.shoulder.z);
  armR.position.set(-rig.shoulder.x, rig.shoulder.y, rig.shoulder.z);

  chassis.add(body, windows, plate, wing, exhaust, steeringColumn, steeringWheel, armL, armR, driver);
  root.add(chassis);

  // rodas. o entre-eixos vem do tuning, igual na fisica
  const halfBase = KART_TYPES[type].wheelBase / 2;
  const wheelX = shape.bodyWidth / 2 + shape.wheelWidth / 2 - 0.02;
  const tireMaterials = [shared.tireTread, shared.tireCap, shared.tireCap];
  const nodes = {
    root, chassis, body, windows, number: plate, wing, exhaust, steeringColumn, steeringWheel, armL, armR,
    driver, torso, head, helmet,
  };

  for (const [side, x] of [['L', wheelX], ['R', -wheelX]]) {
    // na frente, um no pra direcao (y) e outro pro giro (x), senao as rotacoes se misturam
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
    helmetTexture, // usado no painel de UV do modo debug
    wheelRadius: shape.wheelRadius,
    rig, // medidas do volante e bracos
    // estado so da animacao (giro das rodas, inclinacao do chassi, cabeca...), fica fora do KartState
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
  poseSteering(model, 0); // volante reto e maos no lugar desde o inicio
  return model;
}
