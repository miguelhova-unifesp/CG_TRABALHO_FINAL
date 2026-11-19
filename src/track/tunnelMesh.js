// Tunel gerado da spline (regra 5) no trecho [start, end] de TrackData.tunnel: paredes + teto de
// concreto, luminarias emissivas no teto e algumas PointLights. Mesmo esquema de UV das outras faixas:
// v = arco da linha media da face / tile; u = metros no perfil / tile (ver docs/TRACK.md).
import { BoxGeometry, Euler, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PointLight, Quaternion, Vector3 } from 'three';
import { TRACK_GEN } from '../config/tuning.js';
import { samplePose } from './trackGeometry.js';
import { createStripBuilder, offsetArcLength } from './trackMeshes.js';

const LAMP_SIZE = [1.6, 0.12, 0.45]; // m - luminaria (largura na pista, altura, comprimento)
const LAMP_COLOR = 0xfff1d0;
const LIGHT_DROP = 0.8; // m - PointLight um pouco abaixo do teto

/**
 Perfil do tunel (secao transversal): [deslocamento lateral d (+ = esquerda), altura y] dos 2
 vertices de cada face e a normal (lateral em multiplos do vetor esquerda, up em Y).
 */
function tunnelFaces() {
  const { wallOffset: W, height: H, thickness: T } = TRACK_GEN.tunnel;
  return [
    { a: [W, 0], b: [W, H], lateral: -1, up: 0 }, // parede interna esquerda (virada para a pista)
    { a: [-W, 0], b: [-W, H], lateral: 1, up: 0 }, // parede interna direita
    { a: [W, H], b: [-W, H], lateral: 0, up: -1 }, // teto, face de baixo
    { a: [W + T, 0], b: [W + T, H + T], lateral: 1, up: 0 }, // parede externa esquerda
    { a: [-W - T, 0], b: [-W - T, H + T], lateral: -1, up: 0 }, // parede externa direita
    { a: [W + T, H + T], b: [-W - T, H + T], lateral: 0, up: 1 }, // cobertura
  ];
}

/**
 * @param {import('./trackGeometry.js').TrackSamples} samples
 * @param {{ first: number, last: number }} range indices das amostras cobertas (first < last, sem
 *   passar pela emenda da volta)
 * @returns {import('three').BufferGeometry}
 */
export function createTunnelGeometry(samples, { first, last }) {
  const { px, pz, lx, lz, tx, tz } = samples;
  const { wallOffset: W, height: H, thickness: T, uvTile } = TRACK_GEN.tunnel;
  const rows = last - first + 1;
  const builder = createStripBuilder();

  for (const f of tunnelFaces()) {
    // arco da linha media desta face (paredes: o proprio deslocamento; teto: a linha central)
    const s = offsetArcLength(samples, (f.a[0] + f.b[0]) / 2);
    const width = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
    builder.addStrip(
      rows,
      2,
      (r, k, p, n) => {
        const i = first + r;
        const [d, y] = k === 0 ? f.a : f.b;
        p[0] = px[i] + lx[i] * d;
        p[1] = y;
        p[2] = pz[i] + lz[i] * d;
        n[0] = lx[i] * f.lateral;
        n[1] = f.up;
        n[2] = lz[i] * f.lateral;
      },
      (k) => (k === 0 ? 0 : width / uvTile),
      (r) => (s[first + r] - s[first]) / uvTile,
    );
  }

  // Portais: em cada ponta, 2 pilares e a viga do teto, virados para fora do tunel
  const caps = [
    [W, W + T, 0, H + T],
    [-W - T, -W, 0, H + T],
    [-W, W, H, H + T],
  ];
  for (const [i, dir] of [[first, -1], [last, 1]]) {
    for (const [d0, d1, y0, y1] of caps) {
      builder.addStrip(
        2,
        2,
        (r, k, p, n) => {
          const d = k === 0 ? d0 : d1;
          p[0] = px[i] + lx[i] * d;
          p[1] = r === 0 ? y0 : y1;
          p[2] = pz[i] + lz[i] * d;
          n[0] = tx[i] * dir;
          n[1] = 0;
          n[2] = tz[i] * dir;
        },
        (k) => (k === 0 ? d0 : d1) / uvTile,
        (r) => (r === 0 ? y0 : y1) / uvTile,
      );
    }
  }
  return builder.build();
}

/**
 * Arcos (m) das luminarias e das PointLights dentro do tunel.
 * @param {{ start: number, end: number }} range
 */
export function tunnelLightArcs({ start, end }) {
  const { lampSpacing, lights } = TRACK_GEN.tunnel;
  const lamps = [];
  for (let s = start + lampSpacing / 2; s < end; s += lampSpacing) lamps.push(s);
  const points = [];
  for (let k = 0; k < lights; k++) points.push(start + ((end - start) * (k + 0.5)) / lights);
  return { lamps, points };
}

/**
 * Iluminacao coerente: o teto e as paredes projetam a sombra do sol (o interior fica so com a luz
 * hemisferica), as luminarias sao emissivas (brilham sem custo de luz) e poucas PointLights sem
 * sombra, com alcance curto, iluminam o asfalto e os karts la dentro.
 * @param {import('./trackGeometry.js').TrackSamples} samples
 * @param {NonNullable<import('./trackLayout.js').TrackLayout['tunnel']>} range
 * @param {{ concrete: import('three').Material }} materials
 * @returns {{ group: Group, dispose: () => void }}
 */
export function createTunnel(samples, range, materials) {
  const { height: H, lightIntensity, lightDistance } = TRACK_GEN.tunnel;
  const group = new Group();
  group.name = 'tunnel';

  const shell = new Mesh(createTunnelGeometry(samples, range), materials.concrete);
  shell.name = 'tunnelShell';
  shell.castShadow = true;
  shell.receiveShadow = true;

  const { lamps, points } = tunnelLightArcs(range);
  const lampGeometry = new BoxGeometry(...LAMP_SIZE);
  const lampMaterial = new MeshStandardMaterial({ color: 0x222222, emissive: LAMP_COLOR, emissiveIntensity: 2.5 });
  const lampMesh = new InstancedMesh(lampGeometry, lampMaterial, lamps.length);
  lampMesh.name = 'tunnelLamps';
  const pose = { x: 0, z: 0, heading: 0 };
  const m = new Matrix4();
  const q = new Quaternion();
  const e = new Euler();
  const one = new Vector3(1, 1, 1);
  const p = new Vector3();
  lamps.forEach((s, k) => {
    samplePose(samples, s, 0, pose);
    q.setFromEuler(e.set(0, pose.heading, 0));
    m.compose(p.set(pose.x, H - LAMP_SIZE[1] / 2, pose.z), q, one);
    lampMesh.setMatrixAt(k, m);
  });

  group.add(shell, lampMesh);
  for (const s of points) {
    samplePose(samples, s, 0, pose);
    const light = new PointLight(LAMP_COLOR, lightIntensity, lightDistance, 2);
    light.position.set(pose.x, H - LIGHT_DROP, pose.z);
    group.add(light);
  }

  return {
    group,
    dispose() {
      shell.geometry.dispose();
      lampGeometry.dispose();
      lampMaterial.dispose();
      lampMesh.dispose();
      group.traverse((o) => o.isLight && o.dispose());
      group.removeFromParent();
    },
  };
}
