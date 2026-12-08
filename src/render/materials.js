// Materiais e texturas. Os karts compartilham quase tudo, so a cor e o numero sao de cada um.
import { CanvasTexture, DoubleSide, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Vector2 } from 'three';
import { loadTexture } from './textures.js';

// Quantas vezes a textura repete em 1 unidade de UV (tem que ser inteiro senao a emenda aparece).
// No asfalto 1 UV = ~12 m, entao repete 3x (tile de 4 m). Os outros ja vem em tiles.
const ASPHALT_REPEAT = [3, 3];

// Repeat do xadrez de debug na zebra (u = 1 m, v = 2 m) pra os quadrados nao ficarem esticados.
// Nos outros materiais e (1, 1).
const CURB_CHECKER_REPEAT = [1, 2];

// Xadrez da chegada (a imagem tem 2x2 quadrados). No chao fica com uns 16 quadrados na largura
// e no portico mais ou menos 1 m por quadrado.
const FINISH_LINE_REPEAT = [8, 1];
const FINISH_BANNER_REPEAT = [8, 1];

// Cores usadas no modo debug "sem textura" (mais ou menos a media de cada textura).
// Quem nao esta aqui mantem a cor que ja tinha.
const UNTEXTURED_COLOR = {
  asphalt: 0x5b5d63,
  grass: 0x4f8f34,
  curb: 0xd8d4d0,
  rail: 0x9da1a6,
  tireTread: 0x1b1b1b,
  tireCap: 0x6e6e6e,
  suit: 0x2c3244,
  skin: 0xe0b48c,
  concrete: 0x9b9890,
  finishLine: 0x808080,
  finishBanner: 0x808080,
};

let shared = null;

// materiais compartilhados (chamar configureTextures antes)
export function getMaterials() {
  if (shared) return shared;
  const textures = {
    asphaltColor: loadTexture('asphalt_color', { color: true, repeat: ASPHALT_REPEAT }),
    asphaltNormal: loadTexture('asphalt_normal', { repeat: ASPHALT_REPEAT }),
    asphaltRoughness: loadTexture('asphalt_roughness', { repeat: ASPHALT_REPEAT }),
    grassColor: loadTexture('grass_color', { color: true }),
    curbColor: loadTexture('curb_color', { color: true }),
    railColor: loadTexture('guardrail_color', { color: true }),
    railNormal: loadTexture('guardrail_normal'),
    railRoughness: loadTexture('guardrail_roughness'),
    kartAtlas: loadTexture('kart_atlas', { color: true, clamp: true }),
    // mesmo layout do atlas, mas so o pneu tem relevo/rugosidade
    kartAtlasNormal: loadTexture('kart_atlas_normal', { clamp: true }),
    kartAtlasRoughness: loadTexture('kart_atlas_roughness', { clamp: true }),
    // concreto do tunel e da arquibancada
    concreteColor: loadTexture('concrete_color', { color: true }),
    concreteNormal: loadTexture('concrete_normal'),
    finishLine: loadTexture('finish_checker', { color: true, repeat: FINISH_LINE_REPEAT }),
    finishBanner: loadTexture('finish_checker', { color: true, repeat: FINISH_BANNER_REPEAT }),
  };
  const atlas = textures.kartAtlas;
  shared = {
    asphalt: new MeshStandardMaterial({
      map: textures.asphaltColor,
      normalMap: textures.asphaltNormal,
      normalScale: new Vector2(0.9, 0.9),
      roughnessMap: textures.asphaltRoughness,
      roughness: 1, // multiplica o roughnessMap
    }),
    grass: new MeshStandardMaterial({ map: textures.grassColor, roughness: 1 }),
    curb: new MeshStandardMaterial({ map: textures.curbColor, roughness: 0.7 }),
    rail: new MeshStandardMaterial({
      map: textures.railColor,
      normalMap: textures.railNormal,
      roughnessMap: textures.railRoughness,
      roughness: 1,
      metalness: 0.35, // sem envMap, metal muito alto fica escuro
    }),
    glass: new MeshStandardMaterial({
      color: 0x16202b,
      roughness: 0.15,
      metalness: 0.3,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
    // roughness 1 porque quem manda e o roughnessMap
    tireTread: new MeshStandardMaterial({
      map: atlas,
      normalMap: textures.kartAtlasNormal,
      roughnessMap: textures.kartAtlasRoughness,
      roughness: 1,
    }),
    tireCap: new MeshStandardMaterial({
      map: atlas,
      normalMap: textures.kartAtlasNormal,
      roughnessMap: textures.kartAtlasRoughness,
      roughness: 1,
    }),
    suit: new MeshStandardMaterial({ map: atlas, roughness: 0.8 }),
    skin: new MeshStandardMaterial({ map: atlas, roughness: 0.7 }),
    visor: new MeshStandardMaterial({ color: 0x0c0c10, roughness: 0.1, metalness: 0.5, side: DoubleSide }),
    concrete: new MeshStandardMaterial({
      map: textures.concreteColor,
      normalMap: textures.concreteNormal,
      roughness: 0.92,
    }),
    // polygonOffset pra faixa nao piscar com o asfalto embaixo
    finishLine: new MeshStandardMaterial({
      map: textures.finishLine,
      roughness: 0.7,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    finishBanner: new MeshStandardMaterial({ map: textures.finishBanner, roughness: 0.6 }),
    gantry: new MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.45, metalness: 0.6 }),
    // pecas sem textura: plastico escuro (aerofolio, volante) e metal (escapamento)
    carbon: new MeshStandardMaterial({ color: 0x1b1e25, roughness: 0.5, metalness: 0.25 }),
    metal: new MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.32, metalness: 0.85 }),
    textures,
  };
  shared.curb.userData.checkerRepeat = CURB_CHECKER_REPEAT;
  for (const [name, color] of Object.entries(UNTEXTURED_COLOR)) shared[name].userData.untexturedColor = color;
  return shared;
}

export function disposeMaterials() {
  if (!shared) return;
  const { textures, ...materials } = shared;
  Object.values(materials).forEach((m) => m.dispose());
  Object.values(textures).forEach((t) => t.dispose());
  shared = null;
}

/**
 * Desenha a placa com o numero num canvas
 * @param {number} number
 */
export function createNumberTexture(number) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  g.fillStyle = '#f4f4f0';
  g.beginPath();
  g.roundRect(4, 4, size - 8, size - 8, 18);
  g.fill();
  g.fillStyle = '#111';
  g.font = `bold ${size * 0.7}px sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(number), size / 2, size / 2 + size * 0.05);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

// escurece/clareia uma cor hex e devolve como string CSS
function cssColor(hex, k = 1) {
  const c = [16, 8, 0].map((sh) => Math.round(((hex >> sh) & 255) * k));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

/**
 * Desenha a textura do capacete: cor do kart, uma faixa de cima ate a nuca, uma faixa escura
 * no meio e o numero dos lados e atras.
 * x do canvas = u, y = 1 - v (o topo do canvas e o topo do capacete).
 * @param {{ color: number, number: number, size: { width: number, height: number },
 *   layout: typeof import('../kart/kartUV.js').HELMET_LAYOUT }} options
 */
export function createHelmetTexture({ color, number, size, layout }) {
  const { width: W, height: H } = size;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  const yOf = (v) => (1 - v) * H;
  const equatorY = yOf(layout.equatorV);

  // circulo do numero, um pouco acima do meio
  const r = H * 0.17;
  const cy = equatorY - r * 0.95;

  g.fillStyle = cssColor(color);
  g.fillRect(0, 0, W, H);

  // faixa escura dando a volta
  g.fillStyle = cssColor(color, 0.45);
  g.fillRect(0, equatorY + H * 0.04, W, H * 0.08);

  // faixa branca por cima, da viseira ate a nuca
  const stripe = W * 0.05;
  const stripeEnd = cy - r - 4; // para antes do numero de tras
  for (const u of [layout.front, layout.back]) {
    const x = u * W;
    g.fillStyle = cssColor(color, 0.45);
    g.fillRect(x - stripe / 2 - 3, 0, stripe + 6, stripeEnd);
    g.fillStyle = '#f4f4f0';
    g.fillRect(x - stripe / 2, 0, stripe, stripeEnd);
  }

  // borda de baixo
  g.fillStyle = '#16161a';
  g.fillRect(0, H * 0.9, W, H * 0.1);

  // numeros (na frente nao porque e a viseira)
  const label = String(number);
  g.font = `bold ${Math.round(r * (label.length > 1 ? 1.15 : 1.4))}px sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const u of [layout.left, layout.back, layout.right, layout.right + 1]) {
    const cx = u * W; // o da direita fica em u = 0, metade de cada lado da emenda
    g.fillStyle = '#f4f4f0';
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = cssColor(color, 0.45);
    g.stroke();
    g.fillStyle = '#111';
    g.fillText(label, cx, cy + r * 0.06);
  }

  const texture = new CanvasTexture(canvas);
  texture.name = `helmet-${number}`;
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping; // o u passa um pouco de 1 no polo
  return texture;
}
