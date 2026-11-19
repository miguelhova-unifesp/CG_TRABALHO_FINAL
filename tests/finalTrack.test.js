import { describe, expect, it } from 'vitest';
import { GRID, SCENERY, TRACK_GEN, TRACK_LAYOUT } from '../src/config/tuning.js';
import { createFinishLineGeometry } from '../src/track/finishLine.js';
import { planScenery, tightCurveApexes } from '../src/track/scenery.js';
import { FINAL_TRACK } from '../src/track/trackData.js';
import { buildTrackSamples, samplePose, sampleIndexAt } from '../src/track/trackGeometry.js';
import { createTrackLayout } from '../src/track/trackLayout.js';
import { createRailGeometry } from '../src/track/trackMeshes.js';
import { createTrackQuery } from '../src/track/trackQuery.js';
import { createTunnelGeometry } from '../src/track/tunnelMesh.js';

const samples = buildTrackSamples(FINAL_TRACK);
const query = createTrackQuery(samples);
const layout = createTrackLayout(samples, FINAL_TRACK);
const L = samples.length;
const railOuter = TRACK_GEN.railOffset + TRACK_GEN.railThickness;
const surf = () => ({ onAsphalt: false, index: 0, lateral: 0, offset: 0, s: 0 });

/** Distancia em arco entre a e b, pelo caminho mais curto da volta. */
const arcGap = (a, b) => {
  const d = Math.abs(a - b) % L;
  return Math.min(d, L - d);
};

describe('pista final: tracado', () => {
  it('~1.200 m, ~24 pontos de controle, amostras a ~2 m', () => {
    expect(L).toBeGreaterThan(1150);
    expect(L).toBeLessThan(1300);
    expect(FINAL_TRACK.controlPoints.length).toBeGreaterThanOrEqual(22);
    expect(FINAL_TRACK.controlPoints.length).toBeLessThanOrEqual(26);
    expect(L / samples.count).toBeCloseTo(TRACK_GEN.sampleSpacing, 1);
  });

  it('a largada fica no 1o ponto (s = 0), sentido +Z', () => {
    const [x, z] = FINAL_TRACK.start.position;
    expect(samples.px[0]).toBeCloseTo(x, 6);
    expect(samples.pz[0]).toBeCloseTo(z, 6);
    expect(samplePose(samples, 0).heading).toBeCloseTo(FINAL_TRACK.start.heading, 2);
  });

  it('raio minimo maior que o rail (a fita do rail nao dobra) e o grampo e a curva mais fechada', () => {
    let maxK = 0;
    for (let i = 0; i < samples.count; i++) maxK = Math.max(maxK, Math.abs(samples.curvature[i]));
    expect(1 / maxK).toBeGreaterThan(railOuter + 4);
    // tem um grampo de verdade (raio < 20 m) e 180 graus de giro em volta dele
    expect(1 / maxK).toBeLessThan(20);
  });

  it('tem um grampo de ~180 graus e curvas para os dois lados (S)', () => {
    let left = 0, right = 0;
    let turnNearHairpin = 0;
    const ds = L / samples.count;
    let iMax = 0;
    for (let i = 0; i < samples.count; i++) {
      const k = samples.curvature[i];
      if (Math.abs(k) > Math.abs(samples.curvature[iMax])) iMax = i;
      if (k > 1 / 40) left++;
      if (k < -1 / 40) right++;
    }
    for (let i = 0; i < samples.count; i++) {
      if (arcGap(samples.dist[i], samples.dist[iMax]) < 40) turnNearHairpin += samples.curvature[i] * ds;
    }
    expect(Math.abs(turnNearHairpin)).toBeGreaterThan(Math.PI * 0.85);
    expect(left).toBeGreaterThan(10);
    expect(right).toBeGreaterThan(10);
  });

  it('trechos distantes ficam afastados: os rails (e as paredes do tunel) nunca se cruzam', () => {
    const tunnelOuter = TRACK_GEN.tunnel.wallOffset + TRACK_GEN.tunnel.thickness;
    let min = Infinity;
    for (let i = 0; i < samples.count; i++) {
      for (let j = i + 1; j < samples.count; j++) {
        if (arcGap(samples.dist[i], samples.dist[j]) < 60) continue;
        min = Math.min(min, Math.hypot(samples.px[i] - samples.px[j], samples.pz[i] - samples.pz[j]));
      }
    }
    expect(min).toBeGreaterThan(2 * Math.max(railOuter, tunnelOuter) + 4);
  });

  it('a fita do rail anda sempre no sentido da pista (inclusive no grampo e nos S)', () => {
    const g = createRailGeometry(samples);
    const pos = g.attributes.position;
    const rows = samples.count + 1;
    for (let face = 0; face < 6; face++) {
      const first = face * rows * 2;
      for (let r = 1; r < rows; r++) {
        const i = first + r * 2, j = first + (r - 1) * 2;
        const s = (r - 1) % samples.count;
        const dot = (pos.getX(i) - pos.getX(j)) * samples.tx[s] + (pos.getZ(i) - pos.getZ(j)) * samples.tz[s];
        expect(dot).toBeGreaterThan(0);
      }
    }
  });
});

describe('consulta da pista: offset com sinal e arco', () => {
  it('offset > 0 a esquerda, < 0 a direita; s acompanha a amostra', () => {
    const out = surf();
    for (let i = 3; i < samples.count; i += 11) {
      const { px, pz, lx, lz, dist } = samples;
      query.surfaceAt(px[i] + lx[i] * 4, pz[i] + lz[i] * 4, -1, out);
      expect(out.offset).toBeCloseTo(4, 1);
      expect(arcGap(out.s, dist[i])).toBeLessThan(0.5);
      query.surfaceAt(px[i] - lx[i] * 4, pz[i] - lz[i] * 4, i, out);
      expect(out.offset).toBeCloseTo(-4, 1);
      expect(out.lateral).toBeCloseTo(4, 1);
    }
  });

  it('s cresce ao longo da volta e fica em [0, L)', () => {
    const out = surf();
    let prev = -1;
    for (let k = 0; k < 200; k++) {
      const p = samplePose(samples, (L * (k + 0.5)) / 200, 1.5);
      query.surfaceAt(p.x, p.z, -1, out);
      expect(out.s).toBeGreaterThanOrEqual(0);
      expect(out.s).toBeLessThan(L);
      expect(out.s).toBeGreaterThan(prev);
      prev = out.s;
    }
  });
});

describe('dados de corrida gerados da spline', () => {
  it('160 waypoints igualmente espacados, em ordem, sobre a linha central', () => {
    const w = layout.waypoints;
    expect(w.count).toBe(TRACK_LAYOUT.waypointCount);
    expect(w.count).toBe(160);
    const out = surf();
    for (let k = 0; k < w.count; k++) {
      const n = (k + 1) % w.count;
      const gap = Math.hypot(w.x[n] - w.x[k], w.z[n] - w.z[k]);
      expect(gap).toBeGreaterThan((L / w.count) * 0.9);
      expect(gap).toBeLessThan((L / w.count) * 1.02);
      expect(query.surfaceAt(w.x[k], w.z[k], -1, out).lateral).toBeLessThan(0.05);
      expect(Number.isFinite(w.curvature[k])).toBe(true);
    }
  });

  it('checkpoints em ordem, o 0 e a linha de chegada (s = 0)', () => {
    const c = layout.checkpoints;
    expect(c.length).toBe(TRACK_LAYOUT.checkpointCount);
    expect(c[0]).toBe(0);
    for (let k = 1; k < c.length; k++) expect(c[k]).toBeGreaterThan(c[k - 1]);
    expect(c[c.length - 1]).toBeLessThan(L);
  });

  it('respawns no centro da pista, alinhados com a tangente, a ~respawnSpacing m', () => {
    const r = layout.respawns;
    expect(r.count).toBeGreaterThan(50);
    const out = surf();
    for (let k = 0; k < r.count; k++) {
      expect(r.s[k]).toBeCloseTo((L * k) / r.count, 6);
      query.surfaceAt(r.x[k], r.z[k], -1, out);
      expect(out.lateral).toBeLessThan(0.05);
      const i = sampleIndexAt(samples, r.s[k]);
      const dot = Math.sin(r.heading[k]) * samples.tx[i] + Math.cos(r.heading[k]) * samples.tz[i];
      expect(dot).toBeGreaterThan(0.99);
    }
    expect(Math.abs(L / r.count - TRACK_LAYOUT.respawnSpacing)).toBeLessThan(1);
  });

  it('grid 2 x 2 escalonado: atras da linha, no asfalto, sem karts encostados', () => {
    const g = layout.grid;
    expect(g.length).toBe(4);
    const out = surf();
    for (const [k, slot] of g.entries()) {
      query.surfaceAt(slot.x, slot.z, -1, out);
      expect(out.onAsphalt).toBe(true);
      expect(out.s).toBeGreaterThan(L - 40); // atras da linha (s = 0)
      expect(Math.abs(out.offset)).toBeCloseTo(GRID.lateralOffset, 1);
      expect(Math.sign(out.offset)).toBe(k % 2 ? 1 : -1);
      for (const other of g.slice(k + 1)) expect(Math.hypot(slot.x - other.x, slot.z - other.z)).toBeGreaterThan(3.5);
    }
    // ordem de largada: a pole e a mais a frente
    for (let k = 1; k < 4; k++) expect(g[k].s).toBeLessThan(g[k - 1].s);
  });
});

describe('tunel', () => {
  const t = layout.tunnel;
  const geo = createTunnelGeometry(samples, t);

  it('fica dentro da volta, num trecho de ~120 m, sem passar pela linha de chegada', () => {
    expect(t.first).toBeLessThan(t.last);
    expect(samples.dist[t.first]).toBeGreaterThanOrEqual(t.start);
    expect(samples.dist[t.last]).toBeLessThanOrEqual(t.end);
    expect(t.end - t.start).toBeGreaterThan(80);
    expect(t.end).toBeLessThan(L);
  });

  it('cobre a pista com folga: parede atras do rail e curvatura suave', () => {
    expect(TRACK_GEN.tunnel.wallOffset).toBeGreaterThan(railOuter);
    for (let i = t.first; i <= t.last; i++) expect(Math.abs(samples.curvature[i])).toBeLessThan(1 / 40);
  });

  it('UV sem NaN; nas paredes/teto v cresce com o arco (sem esticar)', () => {
    const uv = geo.attributes.uv;
    const pos = geo.attributes.position;
    expect(uv.count).toBe(pos.count);
    expect(Array.from(uv.array).every(Number.isFinite)).toBe(true);
    expect(Array.from(pos.array).every(Number.isFinite)).toBe(true);
    const rows = t.last - t.first + 1;
    for (let face = 0; face < 6; face++) {
      const first = face * rows * 2;
      expect(uv.getY(first)).toBe(0);
      // v segue o arco da linha MEDIA da face (mesma convencao de zebras e rails)
      const mid = (r, axis) => (pos[axis](first + r * 2) + pos[axis](first + r * 2 + 1)) / 2;
      for (let r = 1; r < rows; r++) {
        const a = first + r * 2, b = first + (r - 1) * 2;
        const ds = Math.hypot(mid(r, 'getX') - mid(r - 1, 'getX'), mid(r, 'getZ') - mid(r - 1, 'getZ'));
        expect((uv.getY(a) - uv.getY(b)) * TRACK_GEN.tunnel.uvTile).toBeCloseTo(ds, 3);
      }
    }
  });
});

describe('linha de chegada', () => {
  it('atravessa o asfalto inteiro em s = 0, virada para cima', () => {
    const g = createFinishLineGeometry(samples);
    const pos = g.attributes.position;
    const out = surf();
    for (let k = 0; k < 4; k++) {
      query.surfaceAt(pos.getX(k), pos.getZ(k), -1, out);
      expect(out.lateral).toBeCloseTo(FINAL_TRACK.width / 2, 1);
      expect(arcGap(out.s, 0)).toBeLessThan(TRACK_GEN.finishLine.length);
    }
    const idx = g.index.array;
    for (let i = 0; i < idx.length; i += 3) {
      const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]];
      const abx = pos.getX(b) - pos.getX(a), abz = pos.getZ(b) - pos.getZ(a);
      const acx = pos.getX(c) - pos.getX(a), acz = pos.getZ(c) - pos.getZ(a);
      expect(abz * acx - abx * acz).toBeGreaterThan(0);
    }
  });
});

describe('cenario procedural', () => {
  const plan = planScenery(samples, query);
  const out = surf();

  it('deterministico: mesma seed = mesmo cenario', () => {
    expect(planScenery(samples, query)).toEqual(plan);
  });

  it('arvores longe da pista; placas e cones atras dos rails', () => {
    expect(plan.trees.length).toBe(SCENERY.trees);
    for (const t of plan.trees) {
      expect(query.surfaceAt(t.x, t.z, -1, out).lateral).toBeGreaterThanOrEqual(SCENERY.treeMinOffset);
    }
    expect(plan.signs.length).toBeGreaterThan(0);
    expect(plan.cones.length).toBeGreaterThan(0);
    for (const p of [...plan.signs, ...plan.cones]) {
      expect(query.surfaceAt(p.x, p.z, -1, out).lateral).toBeGreaterThan(railOuter + 0.5);
    }
  });

  it('chevrons nas curvas fechadas (grampo e S) e por fora da curva', () => {
    const apexes = tightCurveApexes(samples);
    expect(apexes.length).toBeGreaterThanOrEqual(4);
    for (const s of plan.signs) {
      query.surfaceAt(s.x, s.z, -1, out);
      expect(Math.sign(out.offset)).toBe(-s.dir); // curva a esquerda (dir +1) -> placa a direita
    }
  });

  it('arquibancada ao lado da reta principal, fora da pista', () => {
    const g = plan.grandstand;
    query.surfaceAt(g.x, g.z, -1, out);
    expect(out.offset).toBeCloseTo(SCENERY.grandstand.offset, 0);
    expect(arcGap(out.s, 0)).toBeLessThan(50);
  });
});
