// UVs do kart no atlas (public/textures/kart_atlas.png)
import { BufferAttribute } from 'three';

export const ATLAS_SIZE = 1024; // px
export const KART_TEXEL_DENSITY = 256; // px/m - carcaca

// caixa (em m) que cabe a carcaca de qualquer um dos 4 tipos
export const BODY_FRAME = { xMin: -0.68, xMax: 0.68, yMin: 0, yMax: 1, zMin: -1.8, zMax: 1.8 };

const D = KART_TEXEL_DENSITY;
const F = BODY_FRAME;
const sideW = Math.round((F.zMax - F.zMin) * D); // 922
const sideH = Math.round((F.yMax - F.yMin) * D); // 256
const topH = Math.round((F.xMax - F.xMin) * D); // 348

/**
 Regioes do atlas em pixels [x, y, largura, altura], y pra baixo.
 Deixei 8 px entre elas senao o mipmap mistura uma peca com a outra.
 */
export const ATLAS_RECTS = {
  bodySide: [8, 8, sideW, sideH], // projecao lateral (z, y)
  bodyTop: [8, 280, sideW, topH], // projecao de cima (z, x)
  bodyFront: [8, 644, topH, sideH], // projecao frontal (x, y)
  bodyBack: [372, 644, topH, sideH], // projecao traseira (x, y)
  hub: [776, 644, 160, 160], // tampas do pneu (UV radial do cilindro)
  skin: [776, 820, 160, 80], // cabeca
  tread: [8, 916, 512, 80], // banda de rodagem
  // o capacete nao ta aqui, ele tem uma CanvasTexture propria
  suit: [776, 916, 240, 100], // torso
};

/**
 Capacete: usa o UV padrao da SphereGeometry (u = longitude, v = 1 no topo e 0 embaixo).
 */
export const HELMET_SPHERE = { widthSegments: 20, heightSegments: 14, thetaLength: Math.PI * 0.78 };

/**
 Em que u fica cada lado do capacete. Na SphereGeometry x = -cos(2*pi*u), z = sin(2*pi*u), entao:
 frente em 0.25, esquerda em 0.5, nuca em 0.75 e direita em 0 (ou 1).
 equatorV = v do equador.
 */
export const HELMET_LAYOUT = {
  front: 0.25,
  left: 0.5,
  back: 0.75,
  right: 0,
  equatorV: 1 - Math.PI / 2 / HELMET_SPHERE.thetaLength,
};

/**
 Tamanho do canvas do capacete. A proporcao e (volta no equador) / (arco do topo ate a borda),
 assim os pixels nao ficam esticados no equador.
 */
export const HELMET_TEXTURE_SIZE = {
  width: 512,
  height: Math.round((512 * HELMET_SPHERE.thetaLength) / (2 * Math.PI)), // 200
};

// numero inteiro de garras pra emenda do pneu nao aparecer
export const TREAD_LUGS = 16;

/**
 Converte (s, t) dentro de uma regiao (0 a 1) pro UV do atlas.
 Como a imagem e carregada com flipY, a linha 0 da imagem e v = 1.
 @param {number[]} rect
 @param {number} s
 @param {number} t
 @param {number[]} out
 */
export function rectToAtlas(rect, s, t, out) {
  const [x, y, w, h] = rect;
  out[0] = (x + s * w) / ATLAS_SIZE;
  out[1] = 1 - (y + (1 - t) * h) / ATLAS_SIZE;
  return out;
}

/**
 UV da carcaca: pra cada triangulo escolhe a projecao (lado, cima, frente ou tras) pelo eixo
 em que a normal aponta mais. Todas na mesma escala pra textura nao ficar esticada em lugar nenhum.
 @param {import('three').BufferGeometry} geometry
 */
export function applyBodyBoxUV(geometry) {
  const pos = geometry.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  const out = [0, 0];
  const R = ATLAS_RECTS;
  const sz = (z) => (z - F.zMin) / (F.zMax - F.zMin);
  const sx = (x) => (x - F.xMin) / (F.xMax - F.xMin);
  const sy = (y) => (y - F.yMin) / (F.yMax - F.yMin);

  for (let i = 0; i < pos.count; i += 3) {
    const ax = pos.getX(i + 1) - pos.getX(i), ay = pos.getY(i + 1) - pos.getY(i), az = pos.getZ(i + 1) - pos.getZ(i);
    const bx = pos.getX(i + 2) - pos.getX(i), by = pos.getY(i + 2) - pos.getY(i), bz = pos.getZ(i + 2) - pos.getZ(i);
    const nx = Math.abs(ay * bz - az * by);
    const ny = Math.abs(az * bx - ax * bz);
    const nzSigned = ax * by - ay * bx;
    const nz = Math.abs(nzSigned);
    for (let k = i; k < i + 3; k++) {
      const x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k);
      if (nx >= ny && nx >= nz) rectToAtlas(R.bodySide, sz(z), sy(y), out);
      else if (ny >= nz) rectToAtlas(R.bodyTop, sz(z), sx(x), out);
      else rectToAtlas(nzSigned > 0 ? R.bodyFront : R.bodyBack, sx(x), sy(y), out);
      uv[k * 2] = out[0];
      uv[k * 2 + 1] = out[1];
    }
  }
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  return geometry;
}

/**
 Joga o UV (0 a 1) de cada grupo da geometria pra sua regiao do atlas.
 Se nao tiver grupos, vai tudo pra rects[0].
 @param {import('three').BufferGeometry} geometry
 @param {number[][]} rects um retangulo por grupo
 */

export function remapToAtlas(geometry, rects) {
  const uv = geometry.attributes.uv;
  const index = geometry.index;
  const groups = geometry.groups.length ? geometry.groups : [{ start: 0, count: index ? index.count : uv.count }];
  const done = new Uint8Array(uv.count);
  const out = [0, 0];
  const clamp = (x) => Math.min(1, Math.max(0, x));
  // a SphereGeometry deixa o u dos polos um pouco fora de [0, 1]. no polo o u nao importa,
  // entao da pra limitar sem problema
  const remap = (v, rect) => {
    rectToAtlas(rect, clamp(uv.getX(v)), clamp(uv.getY(v)), out);
    uv.setXY(v, out[0], out[1]);
    done[v] = 1;
  };

  groups.forEach((group, g) => {
    const rect = rects[Math.min(g, rects.length - 1)];
    for (let j = group.start; j < group.start + group.count; j++) {
      const v = index ? index.getX(j) : j;
      if (!done[v]) remap(v, rect);
    }
  });

  // alguns vertices nao estao em nenhum triangulo (tipo o polo da esfera), mas tambem precisam ir
  for (let v = 0; v < uv.count; v++) if (!done[v]) remap(v, rects[0]);
  uv.needsUpdate = true;
  return geometry;
}
